// ============================================================
// Evaluations.gs — Survei Feedback, NPS Dashboard & E-Sertifikat
// ============================================================
//
// Modul ini menangani:
//   1. Submit survei feedback peserta (publik, pakai registration_id)
//   2. Upload foto dokumentasi (ke Drive) → Wall of Fame
//   3. Kalkulasi NPS Score (Net Promoter Score)
//   4. Kurasi foto oleh admin
//   5. Generate & verifikasi e-sertifikat (hash SHA-256)
//   6. Generate ID Card batch
//
// Schema sheet (tambahkan ke SCHEMA di Database.gs):
//   feedback_surveys: eval_id, event_id, registration_id,
//       nps_score, overall_score, session_ratings_json,
//       testimonial, is_public, photo_urls_json,
//       certificate_issued, submitted_at
//
//   gallery_photos: photo_id, event_id, survey_id, photo_url,
//       caption, uploader_name, curation_status, created_at
//
//   certificates: cert_id, event_id, recipient_id, recipient_type,
//       recipient_name, hash_id, issued_at, cert_url
// ============================================================

// ============================================================
// SUBMIT EVALUASI (PUBLIK)
// ============================================================

/**
 * Peserta submit survei feedback setelah event.
 * Tidak perlu login — tapi butuh registration_id yang valid.
 * Setelah submit → otomatis unlock tombol klaim e-sertifikat.
 *
 * @param {Object} data - {
 *   registration_id,
 *   nps_score (0-10),
 *   overall_score (1-5),
 *   session_ratings: { session_name: score, ... },
 *   testimonial,
 *   is_public,
 *   photo_base64_list: ['data:image/jpeg;base64,...', ...]
 * }
 */
function handleSubmitEvaluation(data) {
  const { registration_id, nps_score, overall_score, testimonial } = data;

  if (!registration_id) {
    return jsonError('registration_id wajib diisi.', 400);
  }

  // Validasi registrasi
  const reg = findOne(SHEETS.REGISTRATIONS, 'registration_id', registration_id);
  if (!reg) return jsonError('Registrasi tidak ditemukan.', 404);

  if (reg.payment_status !== STATUS.PAID) {
    return jsonError('Hanya peserta dengan pembayaran lunas yang bisa mengisi survei.', 403);
  }

  // Cek sudah pernah submit
  const existing = findWhere(SHEETS.FEEDBACK_SURVEYS, { registration_id });
  if (existing.length > 0) {
    return jsonError('Anda sudah pernah mengisi survei untuk pendaftaran ini.', 409);
  }

  // Validasi NPS score
  const nps = parseInt(nps_score);
  if (isNaN(nps) || nps < 0 || nps > 10) {
    return jsonError('NPS score harus antara 0-10.', 400);
  }

  const event = findOne(SHEETS.EVENTS, 'event_id', reg.event_id);

  // --- Proses upload foto (opsional) ---
  const photoUrls = [];
  if (data.photo_base64_list && Array.isArray(data.photo_base64_list)) {
    data.photo_base64_list.slice(0, 5).forEach((base64, idx) => { // max 5 foto
      try {
        const url = uploadPhotoToDrive(base64, reg.event_id, registration_id, idx);
        if (url) photoUrls.push(url);
      } catch (e) {
        Logger.log('Gagal upload foto: ' + e.message);
      }
    });
  }

  // --- Simpan evaluasi ---
  const evalId = generateId();
  const evalData = {
    eval_id:              evalId,
    event_id:             reg.event_id,
    registration_id,
    nps_score:            nps,
    overall_score:        parseInt(overall_score) || 0,
    session_ratings_json: JSON.stringify(data.session_ratings || {}),
    testimonial:          testimonial || '',
    is_public:            data.is_public !== false, // default true
    photo_urls_json:      JSON.stringify(photoUrls),
    certificate_issued:   false,
    submitted_at:         now(),
  };

  insertRow(SHEETS.FEEDBACK_SURVEYS, evalData);

  // --- Simpan foto ke gallery ---
  photoUrls.forEach(url => {
    insertRow(SHEETS.GALLERY_PHOTOS, {
      photo_id:         generateId(),
      event_id:         reg.event_id,
      survey_id:        evalId,
      photo_url:        url,
      caption:          data.photo_caption || '',
      uploader_name:    reg.attendee_name,
      curation_status:  'PENDING',
      created_at:       now(),
    });
  });

  // --- Generate e-sertifikat otomatis ---
  let certificateUrl = '';
  try {
    const certResult = generateCertificate({
      event_id:        reg.event_id,
      recipient_id:    registration_id,
      recipient_type:  'PESERTA',
      recipient_name:  reg.attendee_name,
      recipient_email: reg.attendee_email,
    });
    certificateUrl = certResult.cert_url || '';

    // Update registration dengan URL sertifikat
    updateRow(SHEETS.REGISTRATIONS, 'registration_id', registration_id, {
      certificate_url: certificateUrl,
    });

    // Mark certificate_issued di evaluation
    updateRow(SHEETS.FEEDBACK_SURVEYS, 'eval_id', evalId, {
      certificate_issued: true,
    });

    // Kirim email sertifikat
    if (certificateUrl) {
      sendCertificateEmail(reg, event, certificateUrl);
    }
  } catch (e) {
    Logger.log('Gagal generate sertifikat: ' + e.message);
  }

  return {
    success: true,
    eval_id: evalId,
    message: 'Survei berhasil dikirim! Terima kasih atas feedback Anda.',
    certificate_url: certificateUrl,
    photos_uploaded: photoUrls.length,
  };
}

// ============================================================
// GET EVALUATIONS (ADMIN)
// ============================================================

/**
 * Ambil semua evaluasi untuk satu event (admin).
 */
function handleGetEvaluations(data, session) {
  const { event_id, page = 1, limit = CONFIG.DEFAULT_PAGE_SIZE } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let evals = findWhere(SHEETS.FEEDBACK_SURVEYS, { event_id });
  evals.sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at));

  // Hanya tampilkan testimonial publik
  const publicTestimonials = evals
    .filter(e => e.is_public && e.testimonial)
    .map(e => ({ eval_id: e.eval_id, testimonial: e.testimonial, nps_score: e.nps_score }));

  const total  = evals.length;
  const offset = (page - 1) * limit;

  return {
    success: true,
    data:    evals.slice(offset, offset + limit),
    meta:    { total, page, limit, total_pages: Math.ceil(total / limit) },
    public_testimonials: publicTestimonials.slice(0, 10),
  };
}

// ============================================================
// NPS DASHBOARD
// ============================================================

/**
 * Kalkulasi NPS Score + distribusi untuk satu event.
 * NPS = (% Promoter − % Detractor) × 100
 * Promoter: score 9-10, Passive: 7-8, Detractor: 0-6
 */
function handleGetNPSSummary(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const evals = findWhere(SHEETS.FEEDBACK_SURVEYS, { event_id });

  if (evals.length === 0) {
    return {
      success: true,
      nps: null,
      message: 'Belum ada responden survei.',
      total_responses: 0,
    };
  }

  const scores = evals.map(e => parseInt(e.nps_score) || 0);
  const total  = scores.length;

  const promoters   = scores.filter(s => s >= 9).length;
  const detractors  = scores.filter(s => s <= 6).length;
  const passives    = total - promoters - detractors;

  const nps = Math.round(((promoters - detractors) / total) * 100);

  // Distribusi 0-10
  const distribution = Array.from({ length: 11 }, (_, i) => ({
    score: i,
    count: scores.filter(s => s === i).length,
  }));

  // Average scores per dimensi
  const avgOverall = evals.reduce((s, e) => s + (parseFloat(e.overall_score) || 0), 0) / total;

  return {
    success: true,
    nps,
    total_responses: total,
    promoters:  { count: promoters,  pct: Math.round((promoters / total) * 100) },
    passives:   { count: passives,   pct: Math.round((passives  / total) * 100) },
    detractors: { count: detractors, pct: Math.round((detractors / total) * 100) },
    distribution,
    avg_overall_score: Math.round(avgOverall * 10) / 10,
    label: nps >= 50 ? 'Excellent' : nps >= 30 ? 'Good' : nps >= 0 ? 'Needs Improvement' : 'Poor',
  };
}

// ============================================================
// GALLERY — Kurasi Foto Wall of Fame
// ============================================================

/**
 * Ambil galeri foto untuk satu event.
 * Admin bisa filter by curation_status.
 */
function handleGetGallery(data, session) {
  const { event_id, curation_status } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let photos = findWhere(SHEETS.GALLERY_PHOTOS, { event_id });
  if (curation_status) {
    photos = photos.filter(p => p.curation_status === curation_status);
  }
  photos.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return { success: true, data: photos, total: photos.length };
}

/**
 * Update status kurasi foto (admin).
 * Status: PENDING → APPROVED_LPJ | HERO | REJECTED
 */
function handleUpdatePhotoStatus(data, session) {
  const { photo_id, curation_status } = data;
  if (!photo_id || !curation_status) {
    return jsonError('photo_id dan curation_status wajib diisi.', 400);
  }

  const validStatuses = ['PENDING', 'APPROVED_LPJ', 'HERO', 'REJECTED'];
  if (!validStatuses.includes(curation_status)) {
    return jsonError('Status tidak valid. Pilih: ' + validStatuses.join(', '), 400);
  }

  const photo = findOne(SHEETS.GALLERY_PHOTOS, 'photo_id', photo_id);
  if (!photo) return jsonError('Foto tidak ditemukan.', 404);

  updateRow(SHEETS.GALLERY_PHOTOS, 'photo_id', photo_id, { curation_status });
  return { success: true, message: `Foto berhasil di-${curation_status.toLowerCase()}.` };
}

// ============================================================
// E-SERTIFIKAT — Generate & Verifikasi
// ============================================================

/**
 * Generate e-sertifikat untuk satu penerima.
 * Hash: SHA-256(eventId + recipientId + timestamp)
 *
 * @param {Object} params - { event_id, recipient_id, recipient_type, recipient_name, recipient_email }
 * @returns {Object} - { cert_id, hash_id, cert_url }
 */
function generateCertificate(params) {
  const { event_id, recipient_id, recipient_type, recipient_name, recipient_email } = params;

  // Cek sudah ada sertifikat
  const existing = findWhere(SHEETS.CERTIFICATES, {
    event_id,
    recipient_id,
    recipient_type,
  });
  if (existing.length > 0) {
    return { cert_id: existing[0].cert_id, hash_id: existing[0].hash_id, cert_url: existing[0].cert_url };
  }

  // Generate hash unik
  const timestamp = Date.now().toString();
  const rawHash   = event_id + recipient_id + timestamp;
  const hashBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    rawHash,
    Utilities.Charset.UTF_8
  );
  const hash_id = hashBytes
    .map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2))
    .join('')
    .slice(0, 32); // ambil 32 karakter pertama

  // Generate URL sertifikat (pakai halaman verifikasi publik)
  const baseUrl  = ScriptApp.getService().getUrl();
  const cert_url = `${baseUrl}?page=public_verify&id=${hash_id}`;

  const cert = {
    cert_id:        generateId(),
    event_id,
    recipient_id,
    recipient_type,
    recipient_name: recipient_name || '',
    hash_id,
    issued_at:      now(),
    cert_url,
  };

  insertRow(SHEETS.CERTIFICATES, cert);

  // Kirim notifikasi WA jika ada nomor (best-effort)
  // sendCertificateWA(recipient_phone, recipient_name, cert_url);

  return { cert_id: cert.cert_id, hash_id, cert_url };
}

/**
 * API handler: generate sertifikat untuk satu peserta/pembicara/volunteer.
 */
function handleGenerateCertificate(data, session) {
  const { event_id, recipient_id, recipient_type } = data;
  if (!event_id || !recipient_id || !recipient_type) {
    return jsonError('event_id, recipient_id, recipient_type wajib diisi.', 400);
  }

  const validTypes = ['PESERTA', 'PEMBICARA', 'VOLUNTEER'];
  if (!validTypes.includes(recipient_type)) {
    return jsonError('recipient_type tidak valid. Pilih: ' + validTypes.join(', '), 400);
  }

  const result = generateCertificate(data);
  return { success: true, ...result, message: 'Sertifikat berhasil digenerate.' };
}

/**
 * Batch generate sertifikat untuk semua peserta/volunteer suatu event.
 */
function handleBatchGenerateCertificates(data, session) {
  const { event_id, recipient_type = 'PESERTA' } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let recipients = [];

  if (recipient_type === 'PESERTA') {
    const regs = findWhere(SHEETS.REGISTRATIONS, { event_id });
    recipients = regs
      .filter(r => r.payment_status === STATUS.PAID)
      .map(r => ({
        event_id,
        recipient_id:   r.registration_id,
        recipient_type: 'PESERTA',
        recipient_name: r.attendee_name,
        recipient_email: r.attendee_email,
      }));
  } else if (recipient_type === 'VOLUNTEER') {
    const volunteers = findWhere(SHEETS.VOLUNTEER_APPLICATIONS, { event_id });
    recipients = volunteers
      .filter(v => v.status === STATUS.APPROVED)
      .map(v => ({
        event_id,
        recipient_id:   v.application_id,
        recipient_type: 'VOLUNTEER',
        recipient_name: v.applicant_name,
        recipient_email: v.applicant_email,
      }));
  }

  let generated = 0;
  const results = [];

  recipients.forEach(r => {
    try {
      const cert = generateCertificate(r);
      results.push(cert);
      generated++;
    } catch (e) {
      Logger.log('Gagal generate cert untuk ' + r.recipient_id + ': ' + e.message);
    }
  });

  return {
    success: true,
    message: `${generated} sertifikat berhasil digenerate.`,
    total: recipients.length,
    generated,
    results,
  };
}

/**
 * Verifikasi keaslian sertifikat via hash_id (PUBLIK — tanpa login).
 * Dipakai di portal publik ?page=public_verify
 */
function handleVerifyCertificate(data) {
  const { hash_id } = data;
  if (!hash_id) return jsonError('hash_id wajib diisi.', 400);

  const cert = findOne(SHEETS.CERTIFICATES, 'hash_id', hash_id);

  if (!cert) {
    return {
      success: false,
      valid:   false,
      message: 'Sertifikat tidak ditemukan. Hash mungkin tidak valid atau sudah dihapus.',
    };
  }

  // Ambil info event
  const event = findOne(SHEETS.EVENTS, 'event_id', cert.event_id);

  return {
    success: true,
    valid:   true,
    certificate: {
      hash_id:        cert.hash_id,
      recipient_name: cert.recipient_name,
      recipient_type: cert.recipient_type,
      event_name:     event ? event.name : '',
      event_date:     event ? event.start_date : '',
      venue:          event ? event.venue_name  : '',
      issued_at:      cert.issued_at,
    },
  };
}

// ============================================================
// ID CARD GENERATOR
// ============================================================

/**
 * Generate ID Card untuk semua peserta/panitia satu event.
 * Output: list URL Drive per ID card (atau folder URL).
 *
 * Saat ini: generate placeholder URL — implementasi PDF
 * memerlukan Google Docs template di Drive.
 */
function handleGenerateIdCards(data, session) {
  const { event_id, recipient_type = 'PESERTA' } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  let recipients = [];

  if (recipient_type === 'PESERTA') {
    const regs = findWhere(SHEETS.REGISTRATIONS, { event_id });
    recipients = regs.filter(r => r.payment_status === STATUS.PAID);
  } else if (recipient_type === 'PANITIA') {
    const staff = readAll(SHEETS.STAFF);
    // Filter staff yang terlibat di event ini via assignments
    const assignments = findWhere(SHEETS.ASSIGNMENTS, { event_id });
    const staffIds = assignments.map(a => a.staff_id);
    recipients = staff.filter(s => staffIds.includes(s.staff_id));
  }

  if (recipients.length === 0) {
    return jsonError('Tidak ada penerima ID card untuk segmen ini.', 404);
  }

  // TODO: Implementasi generasi PDF via Google Docs API
  // Setiap ID card: render template HTML → export PDF → simpan ke Drive
  // Untuk sekarang: return info statistik + placeholder
  Logger.log(`[ID Card] Akan generate ${recipients.length} ID card untuk event ${event.name}`);

  return {
    success: true,
    message: `${recipients.length} ID Card siap digenerate.`,
    total: recipients.length,
    recipient_type,
    event_name: event.name,
    // drive_folder_url: '<akan diisi setelah implementasi PDF>',
    note: 'Implementasi PDF export via Google Docs API diperlukan. Hubungi administrator untuk setup template.',
  };
}

// ============================================================
// HELPER: Upload Foto ke Google Drive
// ============================================================

/**
 * Upload foto base64 ke folder Drive event.
 *
 * @param {string} base64Data   — format: 'data:image/jpeg;base64,...'
 * @param {string} event_id
 * @param {string} registration_id
 * @param {number} idx          — nomor urut foto
 * @returns {string} URL publik foto
 */
function uploadPhotoToDrive(base64Data, event_id, registration_id, idx) {
  // Pisah header dari data
  const parts    = base64Data.split(';base64,');
  const mimeType = parts[0].replace('data:', '');
  const rawBytes = Utilities.base64Decode(parts[1]);
  const blob     = Utilities.newBlob(rawBytes, mimeType, `photo_${registration_id}_${idx}.jpg`);

  // Cari/buat folder event di Drive
  const folderName = 'EventFlow_Photos_' + event_id;
  let folder;
  const folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    folder = folders.next();
  } else {
    folder = DriveApp.createFolder(folderName);
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }

  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Return direct link
  return `https://drive.google.com/uc?export=view&id=${file.getId()}`;
}

// ============================================================
// HELPER: Kirim Email Sertifikat
// ============================================================

function sendCertificateEmail(reg, event, certificateUrl) {
  try {
    MailApp.sendEmail({
      to:      reg.attendee_email,
      subject: `[EventFlow] E-Sertifikat Anda — ${event ? event.name : 'Event'}`,
      htmlBody: `
        <p>Halo <b>${reg.attendee_name}</b>,</p>
        <p>Terima kasih telah berpartisipasi dalam <b>${event ? event.name : 'acara kami'}</b>!</p>
        <p>E-Sertifikat Anda telah diterbitkan. Klik link di bawah untuk melihat dan mengunduh:</p>
        <p><a href="${certificateUrl}" style="background:#001b44;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none;">Lihat E-Sertifikat Saya</a></p>
        <p style="color:#666;font-size:12px;">Link ini juga bisa digunakan untuk verifikasi keaslian sertifikat Anda.</p>
        <br>
        <p>Salam,<br>Tim EventFlow Pro</p>
      `,
    });
  } catch (e) {
    Logger.log('Gagal kirim email sertifikat: ' + e.message);
  }
}
