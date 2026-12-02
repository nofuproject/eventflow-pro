// ============================================================
// Staff.gs — Manajemen Panitia, Vendor, Volunteer & Job Desk
// ============================================================

// ============================================================
// STAFF CRUD
// ============================================================

function handleGetStaff(data, session) {
  const { role, status, search, page = 1, limit = CONFIG.DEFAULT_PAGE_SIZE } = data;

  let staff = readAll(SHEETS.STAFF);

  if (role)   staff = staff.filter(s => s.role   === role);
  if (status) staff = staff.filter(s => s.status === status);
  if (search) {
    const q = search.toLowerCase();
    staff = staff.filter(s =>
      s.full_name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)     ||
      (s.phone || '').includes(q)
    );
  }

  // Hapus password_hash dari response
  staff = staff.map(s => {
    const { password_hash, ...safe } = s;
    return safe;
  });

  staff.sort((a, b) => a.full_name.localeCompare(b.full_name));

  const total  = staff.length;
  const offset = (page - 1) * limit;

  return {
    success: true,
    data:    staff.slice(offset, offset + limit),
    meta:    { total, page, limit, total_pages: Math.ceil(total / limit) },
  };
}

function handleCreateStaff(data, session) {
  const { full_name, email, password, role, phone } = data;

  if (!full_name || !email || !password || !role) {
    return jsonError('full_name, email, password, dan role wajib diisi.', 400);
  }

  // Cek email duplikat
  const existing = findOne(SHEETS.STAFF, 'email', email.toLowerCase().trim());
  if (existing) {
    return jsonError('Email sudah terdaftar di sistem.', 409);
  }

  // Validasi role
  const validRoles = Object.values(ROLES);
  if (!validRoles.includes(role)) {
    return jsonError('Role tidak valid. Pilih: ' + validRoles.join(', '), 400);
  }

  const newStaff = {
    staff_id:      generateId(),
    full_name:     full_name.trim(),
    email:         email.toLowerCase().trim(),
    password_hash: hashPassword(password),
    role,
    phone:         phone      || '',
    photo_url:     data.photo_url || '',
    status:        STATUS.ACTIVE,
    last_login:    '',
    created_at:    now(),
    notes:         data.notes || '',
  };

  insertRow(SHEETS.STAFF, newStaff);

  // Kirim welcome email
  try {
    MailApp.sendEmail({
      to:      email,
      subject: '[EventFlow Pro] Akun Anda Telah Dibuat',
      htmlBody: `
        <p>Halo ${full_name},</p>
        <p>Akun EventFlow Pro Anda telah dibuat oleh administrator.</p>
        <p><b>Email:</b> ${email}<br>
           <b>Password:</b> ${password}<br>
           <b>Role:</b> ${role}</p>
        <p>Segera login dan ganti password Anda.</p>
        <p><a href="${ScriptApp.getService().getUrl()}?page=login">Login ke EventFlow Pro</a></p>
      `,
    });
  } catch (e) {
    Logger.log('Gagal kirim welcome email: ' + e.message);
  }

  const { password_hash, ...safe } = newStaff;
  return { success: true, staff: safe, message: 'Akun staff berhasil dibuat.' };
}

function handleUpdateStaff(data, session) {
  const { staff_id } = data;
  if (!staff_id) return jsonError('staff_id wajib diisi.', 400);

  const existing = findOne(SHEETS.STAFF, 'staff_id', staff_id);
  if (!existing) return jsonError('Staff tidak ditemukan.', 404);

  const updatable = ['full_name', 'phone', 'photo_url', 'role', 'status', 'notes'];
  const updates = {};
  updatable.forEach(f => { if (data[f] !== undefined) updates[f] = data[f]; });

  updateRow(SHEETS.STAFF, 'staff_id', staff_id, updates);
  return { success: true, message: 'Data staff berhasil diupdate.' };
}

function handleResetStaffPassword(data, session) {
  const { staff_id, new_password } = data;
  if (!staff_id || !new_password) {
    return jsonError('staff_id dan new_password wajib diisi.', 400);
  }

  if (new_password.length < 8) {
    return jsonError('Password minimal 8 karakter.', 400);
  }

  updateRow(SHEETS.STAFF, 'staff_id', staff_id, {
    password_hash: hashPassword(new_password),
  });

  return { success: true, message: 'Password berhasil direset.' };
}

// ============================================================
// JOB DESK
// ============================================================

function handleGetJobdesks(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const jobdesks = findWhere(SHEETS.JOB_DESKS, { event_id });

  // Enrich dengan assignments
  const assignments = findWhere(SHEETS.ASSIGNMENTS, { event_id });

  const enriched = jobdesks.map(jd => {
    const jdAssignments = assignments.filter(a => a.job_id === jd.job_id);
    return {
      ...jd,
      assigned_staff: jdAssignments,
      fill_rate: jd.quota > 0
        ? Math.round((jdAssignments.length / parseInt(jd.quota)) * 100)
        : 0,
    };
  });

  return { success: true, data: enriched };
}

function handleCreateJobdesk(data, session) {
  const { event_id, division_name, role_name, quota } = data;
  if (!event_id || !division_name || !role_name) {
    return jsonError('event_id, division_name, role_name wajib diisi.', 400);
  }

  const jobdesk = {
    job_id:         generateId(),
    event_id,
    division_name,
    role_name,
    description:    data.description    || '',
    quota:          parseInt(quota)     || 0,
    assigned_count: 0,
    status:         STATUS.ACTIVE,
    created_at:     now(),
  };

  insertRow(SHEETS.JOB_DESKS, jobdesk);
  return { success: true, jobdesk, message: 'Job desk berhasil dibuat.' };
}

function handleAssignStaff(data, session) {
  const { event_id, job_id, staff_id } = data;
  if (!event_id || !job_id || !staff_id) {
    return jsonError('event_id, job_id, staff_id wajib diisi.', 400);
  }

  // Cek sudah di-assign ke job ini
  const existing = findWhere(SHEETS.ASSIGNMENTS, { event_id, job_id, staff_id });
  if (existing.length > 0) {
    return jsonError('Staff sudah ditugaskan ke posisi ini.', 409);
  }

  // Cek kuota job desk
  const jobdesk = findOne(SHEETS.JOB_DESKS, 'job_id', job_id);
  if (!jobdesk) return jsonError('Job desk tidak ditemukan.', 404);

  const currentAssigned = findWhere(SHEETS.ASSIGNMENTS, { job_id });
  if (parseInt(jobdesk.quota) > 0 && currentAssigned.length >= parseInt(jobdesk.quota)) {
    return jsonError('Kuota posisi ini sudah penuh.', 409);
  }

  const assignment = {
    assignment_id: generateId(),
    event_id,
    job_id,
    staff_id,
    status:      STATUS.ACTIVE,
    assigned_at: now(),
    notes:       data.notes || '',
  };

  insertRow(SHEETS.ASSIGNMENTS, assignment);

  // Update assigned_count
  updateRow(SHEETS.JOB_DESKS, 'job_id', job_id, {
    assigned_count: currentAssigned.length + 1,
  });

  return { success: true, assignment, message: 'Staff berhasil ditugaskan.' };
}

// ============================================================
// VENDORS
// ============================================================

function handleGetVendors(data, session) {
  const { event_id, category, status } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let vendors = findWhere(SHEETS.VENDORS, { event_id });
  if (category) vendors = vendors.filter(v => v.category === category);
  if (status)   vendors = vendors.filter(v => v.status   === status);

  return { success: true, data: vendors };
}

function handleCreateVendor(data, session) {
  const { event_id, company_name, pic_name, email, category } = data;
  if (!event_id || !company_name || !pic_name) {
    return jsonError('event_id, company_name, pic_name wajib diisi.', 400);
  }

  const vendor = {
    vendor_id:      generateId(),
    event_id,
    company_name,
    pic_name,
    email:          email           || '',
    phone:          data.phone      || '',
    category:       category        || 'sponsor',
    contract_value: parseFloat(data.contract_value) || 0,
    status:         STATUS.PENDING,
    notes:          data.notes      || '',
    created_at:     now(),
  };

  insertRow(SHEETS.VENDORS, vendor);
  return { success: true, vendor, message: 'Vendor berhasil ditambahkan.' };
}

// ============================================================
// DASHBOARD STATS
// ============================================================

function handleGetDashboardStats(data, session) {
  // Ambil semua event milik user (atau semua jika super_admin)
  let events = readAll(SHEETS.EVENTS);
  if (session && session.role && session.role !== ROLES.SUPER_ADMIN && session.staff_id) {
    events = events.filter(e => e.organizer_staff_id === session.staff_id);
  }

  // Filter ke satu event jika dipilih
  if (data.event_id) {
    events = events.filter(e => e.event_id === data.event_id);
  }

  const activeEvents = events.filter(e => e.status === STATUS.ACTIVE);
  const eventIds     = events.map(e => e.event_id);

  // Hitung total registrasi & revenue
  const allRegs  = readAll(SHEETS.REGISTRATIONS).filter(r => eventIds.includes(r.event_id));
  const paidRegs = allRegs.filter(r => r.payment_status === STATUS.PAID);
  const checkedInRegs = allRegs.filter(r => r.check_in_status === STATUS.CHECKED_IN);

  const allPayments  = readAll(SHEETS.PAYMENTS).filter(p => eventIds.includes(p.event_id));
  const totalRevenue = allPayments
    .filter(p => p.transaction_status === 'settlement' || p.transaction_status === 'capture')
    .reduce((s, p) => s + (parseFloat(p.gross_amount) || 0), 0);

  // Event terbaru (sort by created_at desc)
  const recentEvents = [...events]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5);

  // Registrasi terbaru
  const recentRegistrations = [...allRegs]
    .sort((a, b) => new Date(b.registered_at) - new Date(a.registered_at))
    .slice(0, 10);

  return {
    success: true,
    stats: {
      total_events:        events.length,
      active_events:       activeEvents.length,
      total_registrations: allRegs.length,
      paid_registrations:  paidRegs.length,
      checked_in:          checkedInRegs.length,
      total_revenue:       totalRevenue,
    },
    recent_events:        recentEvents,
    recent_registrations: recentRegistrations,
  };
}
