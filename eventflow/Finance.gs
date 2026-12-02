// ============================================================
// Finance.gs — Keuangan, Laporan, dan Payout
// ============================================================

// ============================================================
// FINANCE ENTRIES
// ============================================================

function handleGetFinanceSummary(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const entries = findWhere(SHEETS.FINANCE, { event_id });

  const income = entries
    .filter(e => e.type === 'income')
    .reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);

  const expense = entries
    .filter(e => e.type === 'expense')
    .reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);

  // Pemasukan dari tiket (payments lunas)
  const payments = findWhere(SHEETS.PAYMENTS, { event_id });
  const ticketRevenue = payments
    .filter(p => p.transaction_status === 'settlement' || p.transaction_status === 'capture')
    .reduce((s, p) => s + (parseFloat(p.gross_amount) || 0), 0);

  return {
    success: true,
    summary: {
      ticket_revenue: ticketRevenue,
      manual_income:  income,
      total_income:   ticketRevenue + income,
      total_expense:  expense,
      net:            ticketRevenue + income - expense,
    },
  };
}

function handleGetFinanceEntries(data, session) {
  const {
    event_id, type, category,
    page = 1, limit = CONFIG.DEFAULT_PAGE_SIZE
  } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let entries = findWhere(SHEETS.FINANCE, { event_id });
  if (type) entries = entries.filter(e => e.type === type);
  if (category) entries = entries.filter(e => e.category === category);

  entries.sort((a, b) => new Date(b.date) - new Date(a.date));

  const total  = entries.length;
  const offset = (page - 1) * limit;

  return {
    success: true,
    data:    entries.slice(offset, offset + limit),
    meta:    { total, page, limit, total_pages: Math.ceil(total / limit) },
  };
}

function handleCreateFinanceEntry(data, session) {
  const { event_id, type, category, amount, description, date } = data;
  if (!event_id || !type || !amount || !date) {
    return jsonError('event_id, type, amount, date wajib diisi.', 400);
  }

  const entry = {
    entry_id:       generateId(),
    event_id,
    type,                            // 'income' | 'expense'
    category:       category    || 'lain-lain',
    subcategory:    data.subcategory || '',
    amount:         parseFloat(amount),
    description:    description || '',
    date,
    reference_id:   data.reference_id   || '',
    attachment_url: data.attachment_url || '',
    created_by:     session.staff_id,
    created_at:     now(),
  };

  insertRow(SHEETS.FINANCE, entry);
  return { success: true, entry, message: 'Entri keuangan berhasil disimpan.' };
}

// ============================================================
// PAYOUTS — Pencairan Dana dengan OTP
// ============================================================

function handleGetPayouts(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const payouts = findWhere(SHEETS.PAYOUTS, { event_id });
  payouts.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return { success: true, data: payouts };
}

/**
 * Request payout baru → sistem kirim OTP ke email staff yg request.
 */
function handleRequestPayout(data, session) {
  const { event_id, recipient_name, bank_name, account_number, amount, description } = data;

  if (!event_id || !recipient_name || !bank_name || !account_number || !amount) {
    return jsonError('Semua field payout wajib diisi.', 400);
  }

  // Generate OTP 6 digit
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const otpExpiresAt = new Date();
  otpExpiresAt.setMinutes(otpExpiresAt.getMinutes() + CONFIG.OTP_EXPIRY_MINUTES);

  const payout = {
    payout_id:      generateId(),
    event_id,
    recipient_name,
    bank_name,
    account_number,
    amount:         parseFloat(amount),
    description:    description || '',
    status:         STATUS.PENDING,
    otp_code:       otp,
    otp_expires_at: otpExpiresAt.toISOString(),
    approved_by:    '',
    paid_at:        '',
    created_at:     now(),
  };

  insertRow(SHEETS.PAYOUTS, payout);

  // Kirim OTP ke email requester
  try {
    const staff = findOne(SHEETS.STAFF, 'staff_id', session.staff_id);
    MailApp.sendEmail({
      to:      staff.email,
      subject: '[EventFlow] Kode OTP Pencairan Dana',
      htmlBody: `
        <p>Halo ${staff.full_name},</p>
        <p>Anda meminta pencairan dana sebesar <b>Rp ${parseFloat(amount).toLocaleString('id-ID')}</b>
           ke rekening <b>${bank_name}</b> a/n ${recipient_name}.</p>
        <p>Kode OTP Anda: <b style="font-size:24px;letter-spacing:4px;">${otp}</b></p>
        <p>Kode berlaku selama ${CONFIG.OTP_EXPIRY_MINUTES} menit.</p>
        <p>Jika bukan Anda yang meminta, abaikan email ini dan segera hubungi administrator.</p>
      `,
    });
  } catch (e) {
    Logger.log('Gagal kirim OTP: ' + e.message);
  }

  return {
    success:   true,
    payout_id: payout.payout_id,
    message:   `OTP dikirim ke email Anda. Berlaku ${CONFIG.OTP_EXPIRY_MINUTES} menit.`,
  };
}

/**
 * Verifikasi OTP → approve payout.
 */
function handleVerifyPayoutOTP(data, session) {
  const { payout_id, otp_code } = data;
  if (!payout_id || !otp_code) {
    return jsonError('payout_id dan otp_code wajib diisi.', 400);
  }

  const payout = findOne(SHEETS.PAYOUTS, 'payout_id', payout_id);
  if (!payout) return jsonError('Payout tidak ditemukan.', 404);

  if (payout.status !== STATUS.PENDING) {
    return jsonError('Payout ini sudah diproses.', 409);
  }

  // Cek OTP expired
  if (new Date() > new Date(payout.otp_expires_at)) {
    updateRow(SHEETS.PAYOUTS, 'payout_id', payout_id, { status: 'expired' });
    return jsonError('OTP sudah kadaluarsa. Buat request baru.', 410);
  }

  // Verifikasi kode OTP
  if (payout.otp_code !== otp_code.trim()) {
    return jsonError('Kode OTP salah.', 401);
  }

  // Approve payout
  updateRow(SHEETS.PAYOUTS, 'payout_id', payout_id, {
    status:      STATUS.APPROVED,
    otp_code:    '', // hapus OTP setelah dipakai
    approved_by: session.staff_id,
    paid_at:     now(),
  });

  // Catat sebagai entri keuangan
  handleCreateFinanceEntry({
    event_id:    payout.event_id,
    type:        'expense',
    category:    'payout',
    amount:      payout.amount,
    description: `Payout ke ${payout.recipient_name} (${payout.bank_name})`,
    date:        new Date().toISOString().slice(0, 10),
    reference_id: payout_id,
  }, session);

  return {
    success: true,
    message: `Pencairan Rp ${parseFloat(payout.amount).toLocaleString('id-ID')} berhasil disetujui.`,
  };
}
