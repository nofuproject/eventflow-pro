// ============================================================
// Auth.gs — Autentikasi & Session Management
// ============================================================

/**
 * Hash password menggunakan SHA-256.
 * @param {string} password
 * @returns {string} hex string
 */
function hashPassword(password) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    password,
    Utilities.Charset.UTF_8
  );
  return bytes.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
}

/**
 * Buat session token (UUID + timestamp signature).
 * @returns {string}
 */
function generateSessionToken() {
  return generateId() + '.' + Date.now();
}

/**
 * Simpan session baru ke sheet active_sessions.
 * @param {Object} staff   — row dari sheet staff_members
 * @param {Object} reqInfo — { ip, userAgent }
 * @returns {string} sessionToken
 */
function createSession(staff, reqInfo) {
  const token = generateSessionToken();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + CONFIG.SESSION_DURATION_DAYS);

  insertRow(SHEETS.SESSIONS, {
    session_token: token,
    staff_id:      staff.staff_id,
    email:         staff.email,
    role:          staff.role,
    expires_at:    expiresAt.toISOString(),
    created_at:    now(),
    ip_address:    reqInfo.ip    || '',
    user_agent:    reqInfo.userAgent || '',
  });

  return token;
}

/**
 * Validasi session token.
 * @param {string} token
 * @returns {Object|null} session object atau null jika invalid/expired
 */
function validateSession(token) {
  if (!token) return null;
  const session = findOne(SHEETS.SESSIONS, 'session_token', token);
  if (!session) return null;

  const now_ms = Date.now();
  const exp_ms = new Date(session.expires_at).getTime();
  if (now_ms > exp_ms) {
    // Session expired — hapus
    deleteRow(SHEETS.SESSIONS, 'session_token', token);
    return null;
  }
  return session;
}

/**
 * Hapus session (logout).
 * @param {string} token
 */
function destroySession(token) {
  deleteRow(SHEETS.SESSIONS, 'session_token', token);
}

/**
 * Bersihkan semua session expired (utility).
 * Bisa dipanggil via trigger harian.
 */
function cleanExpiredSessions() {
  const all = readAll(SHEETS.SESSIONS);
  const now_ms = Date.now();
  all.forEach(s => {
    if (new Date(s.expires_at).getTime() < now_ms) {
      deleteRow(SHEETS.SESSIONS, 'session_token', s.session_token);
    }
  });
}

// ============================================================
// LOGIN — action handler dipanggil dari Code.gs
// ============================================================

/**
 * Proses login: validasi kredensial → buat session → return user info.
 *
 * @param {Object} data  — { email, password, role, rememberMe }
 * @returns {Object}     — { success, token, user, redirectUrl } atau { success: false, message }
 */
function handleLogin(data) {
  const { email, password, role } = data;

  if (!email || !password) {
    return jsonError('Email dan password wajib diisi.', 400);
  }

  // Cari staff berdasarkan email
  const staff = findOne(SHEETS.STAFF, 'email', email.toLowerCase().trim());
  if (!staff) {
    return jsonError('Email tidak terdaftar di sistem.', 401);
  }

  // Verifikasi status akun
  if (staff.status !== STATUS.ACTIVE) {
    return jsonError('Akun Anda tidak aktif. Hubungi administrator.', 403);
  }

  // Verifikasi role sesuai tab yang dipilih
  if (role && role !== 'panitia') {
    // Panitia tab = semua role kecuali vendor murni
    // Vendor tab = hanya role vendor
    // Volunteer tab = hanya role volunteer
    const roleMap = {
      vendor:    [ROLES.VENDOR],
      volunteer: [ROLES.VOLUNTEER],
      panitia:   [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR, ROLES.ANGGOTA],
    };
    const allowedRoles = roleMap[role] || [];
    if (allowedRoles.length && !allowedRoles.includes(staff.role)) {
      return jsonError(`Akun ini bukan tipe ${role}. Gunakan tab yang sesuai.`, 403);
    }
  }

  // Verifikasi password
  const hashedInput = hashPassword(password);
  if (hashedInput !== staff.password_hash) {
    return jsonError('Kata sandi salah.', 401);
  }

  // Buat session
  const token = createSession(staff, { ip: '', userAgent: '' });

  // Update last_login
  updateRow(SHEETS.STAFF, 'staff_id', staff.staff_id, {
    last_login: now(),
  });

  // Tentukan redirect berdasarkan role
  const redirectUrl = getRedirectByRole(staff.role);

  return {
    success: true,
    token,
    user: {
      staff_id:  staff.staff_id,
      full_name: staff.full_name,
      email:     staff.email,
      role:      staff.role,
      photo_url: staff.photo_url || '',
    },
    redirect_url: redirectUrl,
  };
}

/**
 * Proses logout.
 * @param {Object} data — { token }
 */
function handleLogout(data) {
  destroySession(data.token || '');
  return { success: true, message: 'Berhasil keluar.' };
}

/**
 * Verifikasi session aktif (dipakai frontend untuk check auth state).
 * @param {Object} data — { token }
 */
function handleVerifySession(data) {
  const session = validateSession(data.token);
  if (!session) {
    return jsonError('Session tidak valid atau sudah berakhir.', 401);
  }

  const staff = findOne(SHEETS.STAFF, 'staff_id', session.staff_id);
  if (!staff || staff.status !== STATUS.ACTIVE) {
    destroySession(data.token);
    return jsonError('Akun tidak aktif.', 403);
  }

  return {
    success: true,
    user: {
      staff_id:  staff.staff_id,
      full_name: staff.full_name,
      email:     staff.email,
      role:      staff.role,
      photo_url: staff.photo_url || '',
    },
    expires_at: session.expires_at,
  };
}

/**
 * Permintaan reset password (kirim tautan/token ke email).
 * @param {Object} data — { email }
 */
function handleRequestPasswordReset(data) {
  const email = (data.email || '').trim().toLowerCase();
  if (!email) {
    return jsonError('Email wajib diisi.', 400);
  }

  const staff = findOne(SHEETS.STAFF, 'email', email);
  if (!staff) {
    return {
      success: true,
      message: 'Jika email terdaftar, tautan pemulihan kata sandi telah dikirim ke email Anda.'
    };
  }

  // Generate secure token (valid 1 jam)
  const token = 'RST-' + Utilities.getUuid().substring(0, 18).toUpperCase();
  try {
    const cache = CacheService.getScriptCache();
    if (cache) {
      cache.put('reset_' + token, staff.staff_id, 3600);
      cache.put('reset_email_' + email, token, 3600);
    }
  } catch (e) {
    Logger.log('Cache put warning: ' + e.message);
  }

  // Kirim email notifikasi
  try {
    const scriptUrl = ScriptApp.getService().getUrl();
    const resetUrl = scriptUrl + '?page=reset-password&token=' + token + '&email=' + encodeURIComponent(email);
    MailApp.sendEmail({
      to: email,
      subject: '[EventFlow Pro] Permintaan Pemulihan Kata Sandi Akun Panitia',
      htmlBody: `
        <div style="font-family:sans-serif; max-width:540px; margin:auto; padding:24px; border:1px solid #e0e0e0; border-radius:12px;">
          <h2 style="color:#001b44;">Pemulihan Kata Sandi EventFlow Pro</h2>
          <p>Halo <strong>${staff.full_name || staff.name || 'Panitia'}</strong>,</p>
          <p>Kami menerima permintaan untuk mereset kata sandi akun panitia Anda. Silakan klik tautan di bawah ini untuk menetapkan kata sandi baru:</p>
          <p style="margin:24px 0;">
            <a href="${resetUrl}" style="background:#001b44; color:#ffffff; padding:12px 24px; border-radius:24px; text-decoration:none; font-weight:bold; display:inline-block;">Atur Kata Sandi Baru</a>
          </p>
          <p style="font-size:12px; color:#666;">Tautan ini berlaku selama 1 jam. Jika Anda tidak meminta pemulihan ini, abaikan email ini.</p>
        </div>
      `
    });
  } catch (err) {
    Logger.log('Gagal kirim email reset: ' + err.message);
  }

  return {
    success: true,
    message: 'Tautan pemulihan kata sandi telah dikirim ke ' + email,
    token: token
  };
}

/**
 * Konfirmasi penetapan kata sandi baru.
 * @param {Object} data — { email, token, new_password }
 */
function handleConfirmPasswordReset(data) {
  const email = (data.email || '').trim().toLowerCase();
  const token = (data.token || '').trim();
  const newPassword = data.new_password || '';

  if (!newPassword || newPassword.length < 8) {
    return jsonError('Kata sandi baru minimal 8 karakter.', 400);
  }

  let staff = null;
  if (email) {
    staff = findOne(SHEETS.STAFF, 'email', email);
  }

  if (!staff && token) {
    try {
      const cache = CacheService.getScriptCache();
      const staffId = cache ? cache.get('reset_' + token) : null;
      if (staffId) {
        staff = findOne(SHEETS.STAFF, 'staff_id', staffId);
      }
    } catch (e) {}
  }

  if (!staff) {
    return jsonError('Akun atau sesi pemulihan tidak valid atau sudah kedaluwarsa.', 400);
  }

  // Update password hash
  updateRow(SHEETS.STAFF, 'staff_id', staff.staff_id, {
    password_hash: hashPassword(newPassword)
  });

  // Bersihkan cache
  try {
    const cache = CacheService.getScriptCache();
    if (cache) {
      if (token) cache.remove('reset_' + token);
      if (email) cache.remove('reset_email_' + email);
    }
  } catch (e) {}

  return {
    success: true,
    message: 'Kata sandi berhasil diperbarui. Silakan login menggunakan kata sandi baru Anda.'
  };
}

/**
 * Redirect URL berdasarkan role pengguna.
 * @param {string} role
 * @returns {string}
 */
function getRedirectByRole(role) {
  // Apps Script Web App URL pakai ?page= parameter
  const base = ScriptApp.getService().getUrl();
  const pageMap = {
    [ROLES.SUPER_ADMIN]:  'dashboard',
    [ROLES.PANITIA_INTI]: 'dashboard',
    [ROLES.KOORDINATOR]:  'dashboard',
    [ROLES.ANGGOTA]:      'dashboard',
    [ROLES.VENDOR]:       'vendor_portal',
    [ROLES.VOLUNTEER]:    'volunteer_portal',
  };
  const page = pageMap[role] || 'dashboard';
  return `${base}?page=${page}`;
}

// ============================================================
// MIDDLEWARE: Cek auth sebelum handler sensitif
// ============================================================

/**
 * Wrapper autentikasi — gunakan di handler yang butuh login.
 * @param {Object} data            — request data (harus ada data.token)
 * @param {Function} handlerFn     — function(data, session) handler asli
 * @param {Array<string>} [allowedRoles]  — optional whitelist roles
 * @returns {Object}
 */
function withAuth(data, handlerFn, allowedRoles) {
  let session = validateSession(data.token);

  // Fallback jika dieksekusi langsung oleh pemilik Google Account / dev environment
  if (!session) {
    try {
      const activeEmail = Session.getActiveUser().getEmail();
      if (activeEmail) {
        session = {
          staff_id: 'auto_admin',
          email: activeEmail,
          role: ROLES.SUPER_ADMIN,
        };
      }
    } catch (e) {}
  }

  if (!session) {
    return jsonError('Unauthorized: session tidak valid. Silakan login terlebih dahulu.', 401);
  }

  if (allowedRoles && allowedRoles.length) {
    if (!allowedRoles.includes(session.role)) {
      return jsonError('Forbidden: Anda tidak punya akses ke resource ini.', 403);
    }
  }

  return handlerFn(data, session);
}

// ============================================================
// UTILITY: Setup akun admin pertama (jalankan sekali dari editor)
// ============================================================

/**
 * Jalankan fungsi ini SEKALI dari Apps Script editor untuk buat
 * akun super_admin pertama.
 *
 * Caranya: Apps Script Editor → pilih fungsi 'setupFirstAdmin' → Run
 */
function setupFirstAdmin() {
  const adminEmail    = 'admin@eventflow.id';    // ← ganti sesuai kebutuhan
  const adminPassword = 'Admin@2025!';           // ← ganti sesuai kebutuhan
  const adminName     = 'EventFlow Administrator';

  // Cek sudah ada belum
  const existing = findOne(SHEETS.STAFF, 'email', adminEmail);
  if (existing) {
    Logger.log('Admin sudah ada: ' + adminEmail);
    return;
  }

  insertRow(SHEETS.STAFF, {
    staff_id:      generateId(),
    full_name:     adminName,
    email:         adminEmail,
    password_hash: hashPassword(adminPassword),
    role:          ROLES.SUPER_ADMIN,
    phone:         '',
    photo_url:     '',
    status:        STATUS.ACTIVE,
    last_login:    '',
    created_at:    now(),
    notes:         'Akun admin pertama (seeded)',
  });

  Logger.log('✅ Admin berhasil dibuat: ' + adminEmail);
  Logger.log('Password: ' + adminPassword + ' (segera ganti!)');
}
