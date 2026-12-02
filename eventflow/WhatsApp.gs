// ============================================================
// WhatsApp.gs — WhatsApp Cloud API Broadcast
// ============================================================

function handleGetWATemplates(data, session) {
  const templates = readAll(SHEETS.WA_TEMPLATES);
  return { success: true, data: templates };
}

/**
 * Kirim broadcast WhatsApp ke segmen peserta.
 * Pakai Utilities.sleep(1000) antar pesan (rate limit Meta API).
 */
function handleSendWABroadcast(data, session) {
  const { event_id, template_name, target_segment, params } = data;

  if (!event_id || !template_name || !target_segment) {
    return jsonError('event_id, template_name, target_segment wajib diisi.', 400);
  }

  // Ambil daftar penerima berdasarkan segmen
  const recipients = getWARecipients(event_id, target_segment);
  if (recipients.length === 0) {
    return jsonError('Tidak ada penerima untuk segmen ini.', 404);
  }

  const broadcastId = generateId();
  const broadcast = {
    broadcast_id:    broadcastId,
    event_id,
    template_name,
    target_segment,
    recipient_count: recipients.length,
    sent_count:      0,
    failed_count:    0,
    status:          'sending',
    scheduled_at:    '',
    executed_at:     now(),
    created_by:      session.staff_id,
    created_at:      now(),
  };
  insertRow(SHEETS.WA_BROADCASTS, broadcast);

  // Kirim ke semua penerima (dengan rate limiting)
  let sent = 0, failed = 0;

  recipients.forEach((rec, idx) => {
    try {
      const result = sendWAMessage(rec.phone, template_name, rec, params || {});
      if (result.success) sent++;
      else failed++;
    } catch (e) {
      Logger.log('WA send error [' + rec.phone + ']: ' + e.message);
      failed++;
    }

    // Rate limiting: tunggu 1 detik setiap pesan
    if (idx < recipients.length - 1) {
      Utilities.sleep(1000);
    }
  });

  // Update broadcast stats
  updateRow(SHEETS.WA_BROADCASTS, 'broadcast_id', broadcastId, {
    sent_count:   sent,
    failed_count: failed,
    status:       'completed',
  });

  return {
    success: true,
    broadcast_id: broadcastId,
    message: `Broadcast selesai. Terkirim: ${sent}, Gagal: ${failed}`,
    stats:   { total: recipients.length, sent, failed },
  };
}

/**
 * Kirim satu pesan WhatsApp via Meta Cloud API.
 */
function sendWAMessage(phone, templateName, recipientData, params) {
  const url = `https://graph.facebook.com/${CONFIG.WA_API_VERSION}/${CONFIG.WA_PHONE_ID}/messages`;

  // Format nomor: harus E.164 (628xxx...)
  const formattedPhone = formatWAPhone(phone);
  if (!formattedPhone) {
    return { success: false, error: 'Nomor tidak valid: ' + phone };
  }

  // Build komponen template (sesuaikan dengan template yang terdaftar di Meta)
  const components = buildTemplateComponents(templateName, recipientData, params);

  const payload = {
    messaging_product: 'whatsapp',
    to:                formattedPhone,
    type:              'template',
    template: {
      name:       templateName,
      language:   { code: 'id' },
      components,
    },
  };

  try {
    const response = UrlFetchApp.fetch(url, {
      method:      'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + CONFIG.WA_ACCESS_TOKEN,
      },
      payload:            JSON.stringify(payload),
      muteHttpExceptions: true,
    });

    const result = JSON.parse(response.getContentText());
    const httpCode = response.getResponseCode();

    if (httpCode === 200 && result.messages) {
      return { success: true, message_id: result.messages[0].id };
    } else {
      Logger.log('WA API error: ' + JSON.stringify(result));
      return { success: false, error: JSON.stringify(result.error) };
    }
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/**
 * Build komponen template WhatsApp.
 * Sesuaikan dengan template yang terdaftar di Meta Business Manager.
 */
function buildTemplateComponents(templateName, recipientData, params) {
  // Template default: konfirmasi registrasi
  if (templateName === 'event_registration_confirmation') {
    return [{
      type: 'body',
      parameters: [
        { type: 'text', text: recipientData.name  || 'Peserta' },
        { type: 'text', text: params.event_name   || '' },
        { type: 'text', text: params.ticket_name  || '' },
        { type: 'text', text: params.event_date   || '' },
        { type: 'text', text: params.venue        || '' },
      ],
    }];
  }

  // Template reminder H-1
  if (templateName === 'event_reminder_h1') {
    return [{
      type: 'body',
      parameters: [
        { type: 'text', text: recipientData.name || 'Peserta' },
        { type: 'text', text: params.event_name  || '' },
        { type: 'text', text: params.event_date  || '' },
        { type: 'text', text: params.venue       || '' },
      ],
    }];
  }

  // Generic — kirim params sebagai text parameters
  if (params.body_params && Array.isArray(params.body_params)) {
    return [{
      type: 'body',
      parameters: params.body_params.map(p => ({ type: 'text', text: String(p) })),
    }];
  }

  return [];
}

/**
 * Ambil daftar penerima berdasarkan segmen.
 */
function getWARecipients(event_id, segment) {
  let regs = findWhere(SHEETS.REGISTRATIONS, { event_id });

  switch (segment) {
    case 'all_registered':
      break;

    case 'paid':
      regs = regs.filter(r => r.payment_status === STATUS.PAID);
      break;

    case 'unpaid':
      regs = regs.filter(r => r.payment_status === STATUS.UNPAID);
      break;

    case 'checked_in':
      regs = regs.filter(r => r.check_in_status === STATUS.CHECKED_IN);
      break;

    case 'not_checked_in':
      regs = regs.filter(r =>
        r.payment_status === STATUS.PAID &&
        r.check_in_status !== STATUS.CHECKED_IN
      );
      break;

    default:
      break;
  }

  return regs
    .filter(r => r.attendee_phone && r.attendee_phone.length >= 9)
    .map(r => ({
      name:    r.attendee_name,
      phone:   r.attendee_phone,
      email:   r.attendee_email,
      reg_id:  r.registration_id,
    }));
}

/**
 * Format nomor telepon ke E.164 (628xxx).
 */
function formatWAPhone(phone) {
  if (!phone) return null;
  let p = phone.replace(/\D/g, '');

  if (p.startsWith('0'))  p = '62' + p.slice(1);
  if (p.startsWith('+'))  p = p.slice(1);
  if (!p.startsWith('62')) p = '62' + p;

  if (p.length < 10 || p.length > 15) return null;
  return p;
}
