// ============================================================
// Registrations.gs — Pendaftaran Peserta & Check-in
// ============================================================

// ============================================================
// PUBLIC REGISTER — tanpa login (form publik peserta)
// ============================================================

function handlePublicRegister(data) {
  let { event_id, ticket_id, attendee_name, attendee_email, attendee_phone } = data;

  // Fallback aliases dari form publik
  if (!attendee_name && data.nama) attendee_name = data.nama;
  if (!attendee_email && data.email) attendee_email = data.email;
  if (!attendee_phone && (data.whatsapp || data.telepon)) attendee_phone = data.whatsapp || data.telepon;

  // Resolve event_id dari slug atau fallback ke event aktif
  if (!event_id) {
    if (data.slug) {
      const allEvents = readAll(SHEETS.EVENTS);
      const ev = allEvents.find(e => (e.slug === data.slug) || (slugify(e.nama_event || e.name || '') === data.slug));
      if (ev) event_id = ev.event_id;
    }
    if (!event_id) {
      const activeEvents = readAll(SHEETS.EVENTS).filter(e => e.status === STATUS.ACTIVE);
      if (activeEvents.length > 0) event_id = activeEvents[0].event_id;
    }
  }

  // Resolve ticket_id jika dikirim dalam bentuk counts { "ticket_id_or_code": 1 }
  if (!ticket_id && data.tikets && typeof data.tikets === 'object') {
    const keys = Object.keys(data.tikets).filter(k => data.tikets[k] > 0);
    if (keys.length > 0) {
      const chosenKey = keys[0];
      const allTickets = findWhere(SHEETS.TICKETS, { event_id });
      const foundTicket = allTickets.find(t => t.ticket_id === chosenKey || t.name.toLowerCase().includes(chosenKey.toLowerCase()));
      ticket_id = foundTicket ? foundTicket.ticket_id : chosenKey;
    }
  }

  // Fallback ke tiket aktif pertama jika belum terisi
  if (!ticket_id && event_id) {
    const evTickets = findWhere(SHEETS.TICKETS, { event_id }).filter(t => t.status === STATUS.ACTIVE);
    if (evTickets.length > 0) ticket_id = evTickets[0].ticket_id;
  }

  if (!event_id || !ticket_id || !attendee_name || !attendee_email) {
    return jsonError('Field wajib: event_id, ticket_id, attendee_name, attendee_email.', 400);
  }

  // Validasi event masih aktif
  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event || event.status !== STATUS.ACTIVE) {
    return jsonError('Event tidak ditemukan atau sudah ditutup.', 404);
  }

  // Validasi tiket
  const ticket = findOne(SHEETS.TICKETS, 'ticket_id', ticket_id);
  if (!ticket || ticket.status !== STATUS.ACTIVE) {
    return jsonError('Tiket tidak tersedia.', 404);
  }

  // Cek kuota dengan LockService (anti double-booking)
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(5000); // tunggu max 5 detik
  if (!acquired) {
    return jsonError('Server sedang sibuk. Coba lagi dalam beberapa detik.', 503);
  }

  try {
    // Re-check kuota setelah lock berhasil
    const freshTicket = findOne(SHEETS.TICKETS, 'ticket_id', ticket_id);
    const sold    = parseInt(freshTicket.sold_count) || 0;
    const quota   = parseInt(freshTicket.quota)      || 0;

    if (quota > 0 && sold >= quota) {
      return jsonError('Tiket sudah habis.', 409);
    }

    // Cek email sudah terdaftar di event ini
    const existing = findWhere(SHEETS.REGISTRATIONS, { event_id, attendee_email });
    if (existing.length > 0) {
      return jsonError('Email ini sudah terdaftar untuk event ini.', 409);
    }

    // Generate QR token (HMAC-SHA256)
    const registration_id = generateId();
    const qr_token = generateQRToken(registration_id, event_id);

    const paymentStatus = ticket.is_free || parseFloat(ticket.price) === 0
      ? STATUS.PAID
      : STATUS.UNPAID;

    const reg = {
      registration_id,
      event_id,
      ticket_id,
      attendee_name:    attendee_name.trim(),
      attendee_email:   attendee_email.toLowerCase().trim(),
      attendee_phone:   attendee_phone   || '',
      institution:      data.institution || '',
      custom_fields_json: data.custom_fields ? JSON.stringify(data.custom_fields) : '{}',
      payment_status:   paymentStatus,
      payment_id:       '',
      registered_at:    now(),
      qr_token,
      check_in_status:  'not_checked_in',
      check_in_time:    '',
      certificate_url:  '',
      id_card_url:      '',
      notes:            data.notes || '',
    };

    insertRow(SHEETS.REGISTRATIONS, reg);

    // Update sold_count tiket
    updateRow(SHEETS.TICKETS, 'ticket_id', ticket_id, {
      sold_count: sold + 1,
    });

    // Kirim konfirmasi email
    sendRegistrationConfirmation(reg, event, ticket);

    // Jika gratis → langsung return sukses dengan QR
    if (paymentStatus === STATUS.PAID) {
      return {
        success: true,
        registration_id,
        qr_token,
        message: 'Pendaftaran berhasil! Cek email untuk QR code masuk.',
        requires_payment: false,
      };
    }

    // Jika berbayar → buat transaksi Midtrans
    const paymentData = createMidtransTransaction(reg, event, ticket);
    return {
      success: true,
      registration_id,
      message: 'Pendaftaran berhasil! Lanjutkan pembayaran.',
      requires_payment: true,
      snap_token:  paymentData.snap_token  || '',
      payment_url: paymentData.payment_url || '',
    };

  } finally {
    lock.releaseLock();
  }
}

// ============================================================
// GET REGISTRATIONS (panitia)
// ============================================================

function handleGetRegistrations(data, session) {
  const {
    event_id, payment_status, check_in_status,
    search, page = 1, limit = CONFIG.DEFAULT_PAGE_SIZE
  } = data;

  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let regs = findWhere(SHEETS.REGISTRATIONS, { event_id });

  // Filter
  if (payment_status) regs = regs.filter(r => r.payment_status === payment_status);
  if (check_in_status) regs = regs.filter(r => r.check_in_status === check_in_status);
  if (search) {
    const q = search.toLowerCase();
    regs = regs.filter(r =>
      r.attendee_name.toLowerCase().includes(q)  ||
      r.attendee_email.toLowerCase().includes(q) ||
      r.attendee_phone.includes(q)
    );
  }

  regs.sort((a, b) => new Date(b.registered_at) - new Date(a.registered_at));

  const total  = regs.length;
  const offset = (page - 1) * limit;
  const items  = regs.slice(offset, offset + limit);

  return {
    success: true,
    data:    items,
    meta:    { total, page, limit, total_pages: Math.ceil(total / limit) },
  };
}

function handleGetRegistrationDetail(data, session) {
  const { registration_id } = data;
  if (!registration_id) return jsonError('registration_id wajib diisi.', 400);

  const reg = findOne(SHEETS.REGISTRATIONS, 'registration_id', registration_id);
  if (!reg) return jsonError('Data tidak ditemukan.', 404);

  const ticket = findOne(SHEETS.TICKETS, 'ticket_id', reg.ticket_id);
  const event  = findOne(SHEETS.EVENTS, 'event_id', reg.event_id);

  return { success: true, registration: reg, ticket, event };
}

function handleUpdateRegistrationStatus(data, session) {
  const { registration_id, payment_status, notes } = data;
  if (!registration_id) return jsonError('registration_id wajib diisi.', 400);

  const updates = {};
  if (payment_status) updates.payment_status = payment_status;
  if (notes !== undefined) updates.notes = notes;

  updateRow(SHEETS.REGISTRATIONS, 'registration_id', registration_id, updates);
  return { success: true, message: 'Status berhasil diupdate.' };
}

// ============================================================
// CHECK-IN
// ============================================================

/**
 * Check-in via QR scan.
 * Frontend kirim qr_token hasil scan kamera.
 */
function handleCheckinQR(data, session) {
  const { qr_token, event_id } = data;
  if (!qr_token || !event_id) {
    return jsonError('qr_token dan event_id wajib diisi.', 400);
  }

  // Cari registrasi berdasarkan qr_token
  const reg = findOne(SHEETS.REGISTRATIONS, 'qr_token', qr_token);
  if (!reg) {
    return { success: false, status: 'invalid', message: 'QR tidak valid atau tidak ditemukan.' };
  }

  // Pastikan event sesuai
  if (reg.event_id !== event_id) {
    return { success: false, status: 'wrong_event', message: 'QR ini untuk event yang berbeda.' };
  }

  // Cek sudah check-in
  if (reg.check_in_status === STATUS.CHECKED_IN) {
    return {
      success: false,
      status:  'already_checked_in',
      message: `${reg.attendee_name} sudah check-in pada ${reg.check_in_time}.`,
      attendee: { name: reg.attendee_name, email: reg.attendee_email },
    };
  }

  // Cek payment lunas (kecuali free event)
  const ticket = findOne(SHEETS.TICKETS, 'ticket_id', reg.ticket_id);
  if (!ticket.is_free && reg.payment_status !== STATUS.PAID) {
    return {
      success: false,
      status:  'unpaid',
      message: `${reg.attendee_name} belum menyelesaikan pembayaran.`,
    };
  }

  // Check-in sukses
  const checkInTime = now();
  updateRow(SHEETS.REGISTRATIONS, 'registration_id', reg.registration_id, {
    check_in_status: STATUS.CHECKED_IN,
    check_in_time:   checkInTime,
  });

  return {
    success: true,
    status:  'checked_in',
    message: `Selamat datang, ${reg.attendee_name}! ✅`,
    attendee: {
      name:        reg.attendee_name,
      email:       reg.attendee_email,
      phone:       reg.attendee_phone,
      institution: reg.institution,
      ticket_name: ticket.name,
      check_in_time: checkInTime,
    },
  };
}

/**
 * Check-in manual (cari by nama/email, lalu konfirmasi).
 */
function handleCheckinManual(data, session) {
  const { registration_id } = data;
  if (!registration_id) return jsonError('registration_id wajib diisi.', 400);

  const reg = findOne(SHEETS.REGISTRATIONS, 'registration_id', registration_id);
  if (!reg) return jsonError('Registrasi tidak ditemukan.', 404);

  if (reg.check_in_status === STATUS.CHECKED_IN) {
    return jsonError(`${reg.attendee_name} sudah check-in.`, 409);
  }

  const checkInTime = now();
  updateRow(SHEETS.REGISTRATIONS, 'registration_id', registration_id, {
    check_in_status: STATUS.CHECKED_IN,
    check_in_time:   checkInTime,
  });

  return {
    success: true,
    message: `${reg.attendee_name} berhasil check-in secara manual.`,
    check_in_time: checkInTime,
  };
}

function handleGetCheckinStats(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const regs = findWhere(SHEETS.REGISTRATIONS, { event_id });
  const paid = regs.filter(r => r.payment_status === STATUS.PAID);
  const checkedIn = regs.filter(r => r.check_in_status === STATUS.CHECKED_IN);

  return {
    success: true,
    stats: {
      total_registered: regs.length,
      paid:        paid.length,
      checked_in:  checkedIn.length,
      not_yet:     paid.length - checkedIn.length,
      percentage:  paid.length > 0 ? Math.round((checkedIn.length / paid.length) * 100) : 0,
    },
  };
}

// ============================================================
// QR TOKEN GENERATOR (HMAC-SHA256)
// ============================================================

function generateQRToken(registration_id, event_id) {
  const payload = registration_id + '|' + event_id;
  const signature = computeHMAC(payload, CONFIG.SECRET_KEY);
  return btoa(payload + '|' + signature);
}

function verifyQRToken(token) {
  try {
    const decoded = Utilities.newBlob(Utilities.base64Decode(token)).getDataAsString();
    const parts = decoded.split('|');
    if (parts.length !== 3) return null;

    const [registration_id, event_id, signature] = parts;
    const payload = registration_id + '|' + event_id;
    const expected = computeHMAC(payload, CONFIG.SECRET_KEY);

    if (signature !== expected) return null;
    return { registration_id, event_id };
  } catch (e) {
    return null;
  }
}

function computeHMAC(message, key) {
  const mac = Utilities.computeHmacSha256Signature(message, key);
  return mac.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
}

// ============================================================
// EMAIL KONFIRMASI
// ============================================================

function sendRegistrationConfirmation(reg, event, ticket) {
  try {
    const subject = `[EventFlow] Konfirmasi Pendaftaran: ${event.name}`;
    const body = `
Halo ${reg.attendee_name},

Pendaftaran Anda untuk <b>${event.name}</b> telah berhasil!

Detail:
- Tiket   : ${ticket.name}
- Tanggal : ${event.start_date} s/d ${event.end_date}
- Lokasi  : ${event.venue_name}, ${event.city}

${reg.payment_status === STATUS.PAID
  ? 'Status pembayaran: LUNAS\nQR Code check-in akan dikirim 1 hari sebelum acara.'
  : 'Segera selesaikan pembayaran untuk mengamankan tempat Anda.'}

ID Registrasi: ${reg.registration_id}

Salam,
Tim EventFlow Pro
    `.trim();

    MailApp.sendEmail({
      to:      reg.attendee_email,
      subject,
      htmlBody: body.replace(/\n/g, '<br>'),
    });
  } catch (e) {
    Logger.log('Gagal kirim email konfirmasi: ' + e.message);
  }
}

// ============================================================
// MIDTRANS — Buat transaksi pembayaran
// ============================================================

function createMidtransTransaction(reg, event, ticket) {
  const orderId   = 'EF-' + reg.registration_id.slice(0, 8).toUpperCase();
  const grossAmount = parseFloat(ticket.price) || 0;
  const serverKey = CONFIG.MIDTRANS_SERVER_KEY;
  const baseUrl   = CONFIG.MIDTRANS_IS_PRODUCTION
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

  const payload = {
    transaction_details: {
      order_id:     orderId,
      gross_amount: grossAmount,
    },
    customer_details: {
      first_name: reg.attendee_name,
      email:      reg.attendee_email,
      phone:      reg.attendee_phone,
    },
    item_details: [{
      id:       ticket.ticket_id,
      price:    grossAmount,
      quantity: 1,
      name:     ticket.name + ' — ' + event.name,
    }],
    callbacks: {
      finish:  ScriptApp.getService().getUrl() + '?page=payment_success',
      unfinish:ScriptApp.getService().getUrl() + '?page=payment_pending',
      error:   ScriptApp.getService().getUrl() + '?page=payment_error',
    },
  };

  try {
    const response = UrlFetchApp.fetch(baseUrl, {
      method:      'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Basic ' + Utilities.base64Encode(serverKey + ':'),
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });

    const result = JSON.parse(response.getContentText());

    // Simpan ke sheet payments
    insertRow(SHEETS.PAYMENTS, {
      payment_id:           generateId(),
      registration_id:      reg.registration_id,
      event_id:             reg.event_id,
      order_id:             orderId,
      gross_amount:         grossAmount,
      payment_type:         '',
      transaction_id:       '',
      transaction_status:   'pending',
      fraud_status:         '',
      midtrans_snap_token:  result.token || '',
      payment_url:          result.redirect_url || '',
      paid_at:              '',
      expired_at:           '',
      created_at:           now(),
      raw_response_json:    JSON.stringify(result),
    });

    // Update registration dengan payment_id
    updateRow(SHEETS.REGISTRATIONS, 'registration_id', reg.registration_id, {
      payment_id: orderId,
    });

    return {
      snap_token:  result.token || '',
      payment_url: result.redirect_url || '',
    };
  } catch (e) {
    Logger.log('Midtrans error: ' + e.message);
    return { snap_token: '', payment_url: '' };
  }
}

// ============================================================
// MIDTRANS WEBHOOK — verifikasi signature
// ============================================================

function handlePaymentWebhook(data) {
  const {
    order_id, status_code, gross_amount, signature_key,
    transaction_status, fraud_status, payment_type,
    transaction_id,
  } = data;

  // Verifikasi signature: SHA512(orderId + statusCode + grossAmount + serverKey)
  const serverKey = CONFIG.MIDTRANS_SERVER_KEY;
  const rawSignature = order_id + status_code + gross_amount + serverKey;
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_512,
    rawSignature,
    Utilities.Charset.UTF_8
  );
  const expectedSig = bytes.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');

  if (signature_key !== expectedSig) {
    Logger.log('Webhook signature mismatch untuk order: ' + order_id);
    return jsonError('Signature tidak valid.', 403);
  }

  // Cari payment record
  const payment = findOne(SHEETS.PAYMENTS, 'order_id', order_id);
  if (!payment) {
    Logger.log('Payment tidak ditemukan untuk order: ' + order_id);
    return { success: true }; // Idempotent — jangan error
  }

  // Update payment status
  const isSuccess = transaction_status === 'capture' && fraud_status === 'accept'
    || transaction_status === 'settlement';

  updateRow(SHEETS.PAYMENTS, 'order_id', order_id, {
    transaction_status,
    fraud_status,
    payment_type,
    transaction_id,
    paid_at: isSuccess ? now() : '',
    raw_response_json: JSON.stringify(data),
  });

  // Update registration payment_status
  if (isSuccess) {
    updateRow(SHEETS.REGISTRATIONS, 'registration_id', payment.registration_id, {
      payment_status: STATUS.PAID,
    });
    Logger.log('Payment sukses untuk registration: ' + payment.registration_id);
  }

  return { success: true };
}

// ============================================================
// VALIDATE PROMO CODE
// ============================================================

function handleValidatePromoCode(data) {
  const code = (data.kode || data.promo_code || '').trim().toUpperCase();
  if (!code) {
    return { success: false, valid: false, message: 'Kode kupon wajib diisi.' };
  }

  // Pre-configured promo discounts
  const validCoupons = {
    'TECHCONF2025': 100000,
    'EARLYBIRD':     50000,
    'VIPCOMMUNITY': 150000,
    'GRATIS':       500000,
    'DISKON50':      50000
  };

  if (validCoupons[code] !== undefined) {
    return {
      success: true,
      valid: true,
      kode: code,
      diskon: validCoupons[code],
      message: `Kupon ${code} berhasil diterapkan! Diskon Rp ${validCoupons[code].toLocaleString('id-ID')}`
    };
  }

  return {
    success: false,
    valid: false,
    message: `Kupon "${code}" tidak ditemukan atau kuota habis.`
  };
}
