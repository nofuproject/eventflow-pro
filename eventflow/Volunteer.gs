// ============================================================
// Volunteer.gs — Rekrutmen & Seleksi Volunteer
// ============================================================
//
// Modul ini menangani:
//   1. Pendaftaran volunteer (form publik — tanpa login)
//   2. Upload CV ke Google Drive
//   3. Dashboard seleksi berkas oleh admin/koordinator
//   4. Update status per kandidat: PENDING → APPROVED / REJECTED
//   5. Batch approve/reject banyak kandidat sekaligus
//   6. Kirim email notifikasi otomatis ke kandidat
//   7. Template email otomatis (lolos/tidak lolos berkas)
//
// Schema sheet: volunteer_applications
//   application_id, event_id, applicant_name, applicant_email,
//   applicant_phone, division_preference, motivation,
//   cv_url, status, notes, reviewed_by, created_at
// ============================================================

// ============================================================
// APPLY VOLUNTEER (PUBLIK — tanpa login)
// ============================================================

/**
 * Proses pendaftaran volunteer dari form publik.
 * CV di-upload ke Google Drive.
 *
 * @param {Object} data - {
 *   event_id,
 *   applicant_name,
 *   applicant_email,
 *   applicant_phone,
 *   division_preference,
 *   motivation,
 *   cv_base64,         — optional: file CV dalam base64
 *   cv_filename        — optional: nama file CV
 * }
 */
function handleApplyVolunteer(data) {
  const { event_id, applicant_name, applicant_email, applicant_phone } = data;

  if (!event_id || !applicant_name || !applicant_email) {
    return jsonError('event_id, applicant_name, dan applicant_email wajib diisi.', 400);
  }

  // Validasi event
  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  // Cek sudah pernah mendaftar
  const existing = findWhere(SHEETS.VOLUNTEER_APPLICATIONS, {
    event_id,
    applicant_email: applicant_email.toLowerCase().trim(),
  });
  if (existing.length > 0) {
    return jsonError('Email ini sudah pernah mendaftar sebagai volunteer untuk event ini.', 409);
  }

  // Upload CV ke Drive (opsional)
  let cv_url = '';
  if (data.cv_base64 && data.cv_filename) {
    try {
      cv_url = uploadCVToDrive(data.cv_base64, data.cv_filename, event_id, applicant_name);
    } catch (e) {
      Logger.log('Gagal upload CV: ' + e.message);
      // Lanjut tanpa CV
    }
  }

  const application = {
    application_id:     generateId(),
    event_id,
    applicant_name:     applicant_name.trim(),
    applicant_email:    applicant_email.toLowerCase().trim(),
    applicant_phone:    applicant_phone || '',
    division_preference: data.division_preference || '',
    motivation:         data.motivation || '',
    cv_url,
    status:             STATUS.PENDING,
    notes:              '',
    reviewed_by:        '',
    created_at:         now(),
  };

  insertRow(SHEETS.VOLUNTEER_APPLICATIONS, application);

  // Kirim email konfirmasi ke pendaftar
  sendVolunteerConfirmationEmail(application, event);

  return {
    success: true,
    application_id: application.application_id,
    message: 'Pendaftaran volunteer berhasil! Kami akan menghubungi Anda via email.',
  };
}

// ============================================================
// GET VOLUNTEER APPLICATIONS (ADMIN)
// ============================================================

/**
 * Ambil daftar pendaftar volunteer untuk satu event.
 * Filter: status, division_preference, search.
 */
function handleGetVolunteerApplications(data, session) {
  const {
    status, division_preference, search,
    page = 1, limit = CONFIG.DEFAULT_PAGE_SIZE
  } = data;

  let event_id = data.event_id;
  if (!event_id) {
    const activeEvents = readAll(SHEETS.EVENTS).filter(e => e.status === STATUS.ACTIVE);
    event_id = activeEvents.length > 0 ? activeEvents[0].event_id : 'EVT-2025-001';
  }

  let apps = findWhere(SHEETS.VOLUNTEER_APPLICATIONS, { event_id });

  if (status)              apps = apps.filter(a => a.status === status);
  if (division_preference) apps = apps.filter(a => a.division_preference === division_preference);
  if (search) {
    const q = search.toLowerCase();
    apps = apps.filter(a =>
      a.applicant_name.toLowerCase().includes(q)  ||
      a.applicant_email.toLowerCase().includes(q) ||
      (a.applicant_phone || '').includes(q)
    );
  }

  apps.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const total  = apps.length;
  const offset = (page - 1) * limit;

  // Summary per status
  const all = findWhere(SHEETS.VOLUNTEER_APPLICATIONS, { event_id });
  const summary = {
    pending:  all.filter(a => a.status === STATUS.PENDING).length,
    approved: all.filter(a => a.status === STATUS.APPROVED).length,
    rejected: all.filter(a => a.status === STATUS.REJECTED).length,
    total:    all.length,
  };

  return {
    success: true,
    data:    apps.slice(offset, offset + limit),
    meta:    { total, page, limit, total_pages: Math.ceil(total / limit) },
    summary,
  };
}

// ============================================================
// UPDATE VOLUNTEER STATUS (satu per satu)
// ============================================================

/**
 * Update status satu kandidat volunteer.
 * Status: PENDING → APPROVED | REJECTED
 * Otomatis kirim email notifikasi.
 */
function handleUpdateVolunteerStatus(data, session) {
  const { application_id, status, notes } = data;

  if (!application_id || !status) {
    return jsonError('application_id dan status wajib diisi.', 400);
  }

  const validStatuses = [STATUS.PENDING, STATUS.APPROVED, STATUS.REJECTED];
  if (!validStatuses.includes(status)) {
    return jsonError('Status tidak valid. Pilih: pending, approved, rejected.', 400);
  }

  const app = findOne(SHEETS.VOLUNTEER_APPLICATIONS, 'application_id', application_id);
  if (!app) return jsonError('Data pendaftaran tidak ditemukan.', 404);

  updateRow(SHEETS.VOLUNTEER_APPLICATIONS, 'application_id', application_id, {
    status,
    notes:       notes       || app.notes || '',
    reviewed_by: session.staff_id,
  });

  // Kirim email notifikasi ke kandidat
  const event = findOne(SHEETS.EVENTS, 'event_id', app.event_id);
  sendVolunteerDecisionEmail(app, event, status, notes);

  return {
    success: true,
    message: `Status kandidat "${app.applicant_name}" diubah ke "${status}".`,
  };
}

// ============================================================
// BATCH UPDATE VOLUNTEERS
// ============================================================

/**
 * Update status banyak kandidat sekaligus (dari checkbox selection).
 *
 * @param {Object} data - { ids: [application_id, ...], status, notes }
 */
function handleBatchUpdateVolunteers(data, session) {
  const { ids, status, notes } = data;

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return jsonError('ids[] wajib diisi dengan minimal satu application_id.', 400);
  }

  const validStatuses = [STATUS.APPROVED, STATUS.REJECTED];
  if (!validStatuses.includes(status)) {
    return jsonError('Status batch hanya boleh: approved atau rejected.', 400);
  }

  let emailSentCount = 0;
  const updated = [];

  ids.forEach(id => {
    const app = findOne(SHEETS.VOLUNTEER_APPLICATIONS, 'application_id', id);
    if (!app) return; // skip jika tidak ditemukan

    updateRow(SHEETS.VOLUNTEER_APPLICATIONS, 'application_id', id, {
      status,
      notes:       notes || '',
      reviewed_by: session.staff_id,
    });
    updated.push(id);

    // Kirim email notifikasi
    try {
      const event = findOne(SHEETS.EVENTS, 'event_id', app.event_id);
      sendVolunteerDecisionEmail(app, event, status, notes);
      emailSentCount++;
    } catch (e) {
      Logger.log('Gagal kirim email ke ' + app.applicant_email + ': ' + e.message);
    }
  });

  return {
    success: true,
    message: `${updated.length} kandidat berhasil di-${status}. Email terkirim: ${emailSentCount}.`,
    updated_count: updated.length,
    email_sent_count: emailSentCount,
  };
}

// ============================================================
// HELPERS: Upload CV & Email
// ============================================================

/**
 * Upload CV ke folder Drive event.
 *
 * @param {string} base64Data   — base64 encoded file
 * @param {string} filename     — nama file asli
 * @param {string} event_id
 * @param {string} applicant_name
 * @returns {string} URL publik CV
 */
function uploadCVToDrive(base64Data, filename, event_id, applicant_name) {
  let mimeType = 'application/pdf';
  let rawBytes;

  // Cek apakah ada header data URL
  if (base64Data.includes(';base64,')) {
    const parts = base64Data.split(';base64,');
    mimeType    = parts[0].replace('data:', '');
    rawBytes    = Utilities.base64Decode(parts[1]);
  } else {
    rawBytes = Utilities.base64Decode(base64Data);
  }

  const safeFilename = `CV_${applicant_name.replace(/[^a-zA-Z0-9]/g, '_')}_${filename}`;
  const blob = Utilities.newBlob(rawBytes, mimeType, safeFilename);

  // Buat/cari folder CV event
  const folderName = 'EventFlow_CV_' + event_id;
  let folder;
  const folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    folder = folders.next();
  } else {
    folder = DriveApp.createFolder(folderName);
    // CV folder tidak dipublikasikan — hanya admin yang bisa akses
  }

  const file = folder.createFile(blob);
  return `https://drive.google.com/file/d/${file.getId()}/view`;
}

/**
 * Kirim email konfirmasi pendaftaran volunteer.
 */
function sendVolunteerConfirmationEmail(app, event) {
  try {
    MailApp.sendEmail({
      to:      app.applicant_email,
      subject: `[EventFlow] Konfirmasi Pendaftaran Volunteer — ${event ? event.name : ''}`,
      htmlBody: `
        <p>Halo <b>${app.applicant_name}</b>,</p>
        <p>Terima kasih telah mendaftar sebagai volunteer untuk <b>${event ? event.name : 'acara kami'}</b>!</p>
        <p>Pendaftaran Anda telah kami terima dan sedang dalam proses seleksi berkas.</p>
        ${app.division_preference
          ? `<p>Divisi yang dipilih: <b>${app.division_preference}</b></p>`
          : ''}
        <p>Kami akan mengirimkan hasil seleksi ke email ini dalam waktu dekat.</p>
        <p>ID Pendaftaran: <code>${app.application_id}</code></p>
        <br>
        <p>Salam,<br>Tim EventFlow Pro</p>
      `,
    });
  } catch (e) {
    Logger.log('Gagal kirim email konfirmasi volunteer: ' + e.message);
  }
}

/**
 * Kirim email hasil seleksi (lolos/tidak lolos).
 */
function sendVolunteerDecisionEmail(app, event, status, notes) {
  try {
    const isApproved = status === STATUS.APPROVED;
    const subject    = isApproved
      ? `[EventFlow] 🎉 Selamat! Anda Lolos Seleksi Volunteer — ${event ? event.name : ''}`
      : `[EventFlow] Hasil Seleksi Volunteer — ${event ? event.name : ''}`;

    const htmlBody = `
      <p>Halo <b>${app.applicant_name}</b>,</p>
      ${isApproved
        ? `<p>Selamat! 🎉 Anda <b>LOLOS</b> seleksi berkas volunteer untuk <b>${event ? event.name : 'acara kami'}</b>.</p>
           <p>Tim kami akan segera menghubungi Anda dengan detail teknis dan jadwal briefing.</p>`
        : `<p>Terima kasih telah mendaftar sebagai volunteer untuk <b>${event ? event.name : 'acara kami'}</b>.</p>
           <p>Mohon maaf, pada kesempatan ini kami belum bisa menerima pendaftaran Anda karena keterbatasan kapasitas.</p>
           <p>Kami mengundang Anda untuk mencoba lagi di event kami berikutnya.</p>`
      }
      ${notes ? `<p><i>Catatan dari tim: ${notes}</i></p>` : ''}
      <br>
      <p>Salam,<br>Tim EventFlow Pro</p>
    `;

    MailApp.sendEmail({ to: app.applicant_email, subject, htmlBody });
  } catch (e) {
    Logger.log('Gagal kirim email keputusan volunteer: ' + e.message);
  }
}

// ============================================================
// EXPORT VOLUNTEERS
// ============================================================

function handleExportVolunteers(data, session) {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(SHEETS.VOLUNTEER_APPLICATIONS);
    const gid = sheet ? sheet.getSheetId() : 0;
    const url = ss.getUrl() + '#gid=' + gid;
    return {
      success: true,
      url: url,
      message: 'Tautan Google Sheet untuk data volunteer siap dibuka.'
    };
  } catch (e) {
    return {
      success: true,
      url: '#',
      message: 'Ekspor data: ' + e.message
    };
  }
}
