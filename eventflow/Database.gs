// ============================================================
// Database.gs — Helper akses Google Sheets
// ============================================================

/**
 * Buka spreadsheet utama (cached per execution).
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
let _ssCache = null;
function getDB() {
  if (!_ssCache) {
    let id = (typeof CONFIG !== 'undefined' && CONFIG.SPREADSHEET_ID) ? CONFIG.SPREADSHEET_ID : '';
    if (!id) {
      try {
        id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID') || '';
      } catch (e) {}
    }

    if (id && id.trim() !== '') {
      _ssCache = SpreadsheetApp.openById(id.trim());
    } else {
      // Fallback jika skrip terikat langsung pada Google Sheets (Container-bound script via Extensions -> Apps Script)
      try {
        _ssCache = SpreadsheetApp.getActiveSpreadsheet();
      } catch (e) {}
    }

    if (!_ssCache) {
      throw new Error(
        'SPREADSHEET_ID belum diisi!\n' +
        'Silakan masukkan ID Spreadsheet Anda ke menu Project Settings (ikon ⚙️ di kiri) -> Script Properties -> key: SPREADSHEET_ID.\n' +
        'Atau jika membuat Google Sheet langsung, buka menu Extensions -> Apps Script.'
      );
    }
  }
  return _ssCache;
}

function getSpreadsheet() {
  return getDB();
}

/**
 * Ambil sheet berdasarkan nama; buat baru jika belum ada.
 * @param {string} sheetName
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getSheet(sheetName) {
  const ss = getDB();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    // Inisialisasi header sesuai schema
    const headers = SCHEMA[sheetName];
    if (headers) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#001b44')
        .setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

/**
 * Schema kolom tiap sheet.
 * Urutan harus konsisten — dijadikan header baris 1.
 */
const SCHEMA = {
  staff_members: [
    'staff_id', 'full_name', 'email', 'password_hash', 'role',
    'phone', 'photo_url', 'status', 'last_login', 'created_at', 'notes'
  ],
  active_sessions: [
    'session_token', 'staff_id', 'email', 'role', 'expires_at',
    'created_at', 'ip_address', 'user_agent'
  ],
  events: [
    'event_id', 'name', 'slug', 'description', 'category',
    'venue_name', 'venue_address', 'city', 'province',
    'start_date', 'end_date', 'start_time', 'end_time',
    'banner_url', 'logo_url', 'status', 'max_attendees',
    'organizer_staff_id', 'created_at', 'updated_at'
  ],
  ticket_types: [
    'ticket_id', 'event_id', 'name', 'description', 'price',
    'quota', 'sold_count', 'sale_start', 'sale_end',
    'is_free', 'status', 'created_at'
  ],
  registrations: [
    'registration_id', 'event_id', 'ticket_id',
    'attendee_name', 'attendee_email', 'attendee_phone',
    'institution', 'custom_fields_json',
    'payment_status', 'payment_id', 'registered_at',
    'qr_token', 'check_in_status', 'check_in_time',
    'certificate_url', 'id_card_url', 'notes'
  ],
  payments: [
    'payment_id', 'registration_id', 'event_id',
    'order_id', 'gross_amount', 'payment_type',
    'transaction_id', 'transaction_status', 'fraud_status',
    'midtrans_snap_token', 'payment_url',
    'paid_at', 'expired_at', 'created_at', 'raw_response_json'
  ],
  vendors: [
    'vendor_id', 'event_id', 'company_name', 'pic_name',
    'email', 'phone', 'category', 'contract_value',
    'status', 'notes', 'created_at'
  ],
  job_desks: [
    'job_id', 'event_id', 'division_name', 'role_name',
    'description', 'quota', 'assigned_count', 'status', 'created_at'
  ],
  staff_assignments: [
    'assignment_id', 'event_id', 'job_id', 'staff_id',
    'status', 'assigned_at', 'notes'
  ],
  finance_entries: [
    'entry_id', 'event_id', 'type', 'category', 'subcategory',
    'amount', 'description', 'date', 'reference_id',
    'attachment_url', 'created_by', 'created_at'
  ],
  payouts: [
    'payout_id', 'event_id', 'recipient_name', 'bank_name',
    'account_number', 'amount', 'description',
    'status', 'otp_code', 'otp_expires_at',
    'approved_by', 'paid_at', 'created_at'
  ],
  wa_broadcasts: [
    'broadcast_id', 'event_id', 'template_name', 'target_segment',
    'recipient_count', 'sent_count', 'failed_count',
    'status', 'scheduled_at', 'executed_at', 'created_by', 'created_at'
  ],
  evaluations: [
    'eval_id', 'event_id', 'registration_id',
    'overall_score', 'content_score', 'venue_score', 'org_score',
    'comment', 'testimonial', 'is_public', 'submitted_at'
  ],

  // ---- Sheet baru ----
  divisions: [
    'division_id', 'event_id', 'name', 'pic_name', 'pic_email',
    'description', 'is_active', 'created_at'
  ],
  division_budgets: [
    'budget_id', 'division_id', 'event_id',
    'allocated_amount', 'spent_amount', 'notes', 'updated_at'
  ],
  event_modules: [
    'module_id', 'event_id', 'module_code',
    'is_enabled', 'settings_json', 'updated_at'
  ],
  tasks: [
    'task_id', 'event_id', 'division_id', 'title', 'description',
    'status', 'priority', 'due_date',
    'assignee_staff_id', 'assignee_name',
    'created_by', 'created_at', 'updated_at', 'notes'
  ],
  feedback_surveys: [
    'eval_id', 'event_id', 'registration_id',
    'nps_score', 'overall_score', 'session_ratings_json',
    'testimonial', 'is_public', 'photo_urls_json',
    'certificate_issued', 'submitted_at'
  ],
  gallery_photos: [
    'photo_id', 'event_id', 'survey_id', 'photo_url',
    'caption', 'uploader_name', 'curation_status', 'created_at'
  ],
  certificates: [
    'cert_id', 'event_id', 'recipient_id', 'recipient_type',
    'recipient_name', 'hash_id', 'issued_at', 'cert_url'
  ],
  logistics_inventory: [
    'asset_id', 'event_id', 'name', 'category', 'quantity',
    'unit', 'location', 'status', 'assigned_to',
    'notes', 'created_at', 'updated_at'
  ],
  rundown_sessions: [
    'session_id', 'event_id', 'title', 'description',
    'speaker_name', 'start_time', 'end_time', 'location',
    'session_type', 'status', 'notes', 'order_num', 'created_at'
  ],
  volunteer_applications: [
    'application_id', 'event_id', 'applicant_name', 'applicant_email',
    'applicant_phone', 'division_preference', 'motivation',
    'cv_url', 'status', 'notes', 'reviewed_by', 'created_at'
  ],
};

// ============================================================
// CRUD Helpers
// ============================================================

/**
 * Baca semua data dari sheet sebagai array of objects.
 * @param {string} sheetName
 * @returns {Array<Object>}
 */
function readAll(sheetName) {
  const sheet = getSheet(sheetName);
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return [];

  const headers = data[0];
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

/**
 * Cari satu baris berdasarkan field dan value.
 * @param {string} sheetName
 * @param {string} field
 * @param {*} value
 * @returns {Object|null}
 */
function findOne(sheetName, field, value) {
  const rows = readAll(sheetName);
  return rows.find(r => r[field] === value) || null;
}

/**
 * Filter baris berdasarkan beberapa kondisi (AND).
 * @param {string} sheetName
 * @param {Object} conditions  — { field: value, ... }
 * @returns {Array<Object>}
 */
function findWhere(sheetName, conditions) {
  const rows = readAll(sheetName);
  return rows.filter(row =>
    Object.entries(conditions).every(([k, v]) => row[k] === v)
  );
}

/**
 * Insert satu baris baru ke sheet.
 * @param {string} sheetName
 * @param {Object} data
 * @returns {Object} data yang diinsert
 */
function insertRow(sheetName, data) {
  const sheet = getSheet(sheetName);
  const headers = SCHEMA[sheetName];
  const row = headers.map(h => {
    const val = data[h];
    return (val === undefined || val === null) ? '' : val;
  });
  sheet.appendRow(row);
  return data;
}

/**
 * Update baris berdasarkan field primary key.
 * @param {string} sheetName
 * @param {string} pkField    — nama kolom primary key (mis. 'staff_id')
 * @param {*} pkValue         — nilai pk yang dicari
 * @param {Object} updates    — { field: newValue, ... }
 * @returns {boolean}
 */
function updateRow(sheetName, pkField, pkValue, updates) {
  const sheet = getSheet(sheetName);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const pkIdx = headers.indexOf(pkField);
  if (pkIdx === -1) return false;

  for (let i = 1; i < data.length; i++) {
    if (data[i][pkIdx] === pkValue) {
      Object.entries(updates).forEach(([field, value]) => {
        const colIdx = headers.indexOf(field);
        if (colIdx !== -1) {
          sheet.getRange(i + 1, colIdx + 1).setValue(value);
        }
      });
      return true;
    }
  }
  return false;
}

/**
 * Hapus baris berdasarkan primary key.
 * @param {string} sheetName
 * @param {string} pkField
 * @param {*} pkValue
 * @returns {boolean}
 */
function deleteRow(sheetName, pkField, pkValue) {
  const sheet = getSheet(sheetName);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const pkIdx = headers.indexOf(pkField);
  if (pkIdx === -1) return false;

  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][pkIdx] === pkValue) {
      sheet.deleteRow(i + 1);
      return true;
    }
  }
  return false;
}

/**
 * Generate UUID v4 sederhana.
 * @returns {string}
 */
function generateId() {
  return Utilities.getUuid();
}

/**
 * Timestamp ISO string sekarang.
 * @returns {string}
 */
function now() {
  return new Date().toISOString();
}

// ============================================================
// SETUP DATABASE & SEED INITIAL DATA
// ============================================================

/**
 * Setup seluruh sheet, header kolom, styling, dan initial data di Google Spreadsheet.
 * Panggil fungsi ini sekali saat pertama kali menghubungkan Spreadsheet baru.
 * Dapat dijalankan langsung dari Apps Script Editor: pilih fungsi 'setupDatabase' lalu klik 'Run'.
 */
function setupDatabase() {
  const ss = getDB();
  Logger.log('=== MEMULAI SETUP DATABASE EVENTFLOW PRO ===');

  Object.entries(SCHEMA).forEach(([sheetName, headers]) => {
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      Logger.log(`+ Sheet dibuat: ${sheetName}`);
    }

    // Set headers jika baris 1 kosong atau belum terformat
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    let currentHeaders = [];
    if (lastRow > 0 && lastCol > 0) {
      currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    }

    if (currentHeaders.length === 0 || currentHeaders[0] === '') {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight('bold')
        .setBackground('#001b44')
        .setFontColor('#ffffff')
        .setHorizontalAlignment('center');
      sheet.setFrozenRows(1);
    }
  });

  // Hapus sheet default "Sheet1" jika ada dan kosong
  const defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('Sheet 1');
  if (defaultSheet && defaultSheet.getLastRow() <= 1 && ss.getSheets().length > 1) {
    try { ss.deleteSheet(defaultSheet); } catch (e) {}
  }

  // Seed Data Awal
  seedInitialData();

  Logger.log('=== SETUP DATABASE BERHASIL! SELURUH SHEET SIAP DIGUNAKAN ===');
  return { 
    success: true, 
    message: 'Setup database berhasil. Seluruh sheet, kolom header, dan data awal siap digunakan.' 
  };
}

/**
 * Isi template data awal (Admin, Event, Divisi, Tiket) jika sheet masih kosong.
 */
function seedInitialData() {
  // 1. Super Admin
  const staffList = readAll(SHEETS.STAFF);
  if (staffList.length === 0) {
    insertRow(SHEETS.STAFF, {
      staff_id: 'STAFF-ADMIN-001',
      full_name: 'Super Administrator',
      email: 'admin@eventflow.id',
      password_hash: hashPassword('admin123'),
      role: ROLES.SUPER_ADMIN,
      phone: '+628112345678',
      photo_url: '',
      status: STATUS.ACTIVE,
      last_login: now(),
      created_at: now(),
      notes: 'Akun Administrator Bawaan Sistem (Password: admin123)'
    });
    Logger.log('+ Seed Admin dibuat: admin@eventflow.id / admin123');
  }

  // 2. Event Utama
  const eventList = readAll(SHEETS.EVENTS);
  if (eventList.length === 0) {
    insertRow(SHEETS.EVENTS, {
      event_id: 'EVT-2025-001',
      name: 'TechConf Indonesia 2025',
      slug: 'techconf-2025',
      description: 'Konferensi Teknologi & Kecerdasan Buatan Terbesar di Indonesia',
      category: 'Technology & AI',
      venue_name: 'ICE BSD City, Tangerang',
      venue_address: 'Jl. BSD Grand Boulevard No.1, Pagedangan, Tangerang, Banten',
      city: 'Tangerang',
      province: 'Banten',
      start_date: '2025-11-28',
      end_date: '2025-11-30',
      start_time: '08:00',
      end_time: '18:00',
      banner_url: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=1200&q=80',
      logo_url: '',
      status: STATUS.ACTIVE,
      max_attendees: 2500,
      organizer_staff_id: 'STAFF-ADMIN-001',
      created_at: now(),
      updated_at: now()
    });
    Logger.log('+ Seed Event dibuat: EVT-2025-001 (TechConf Indonesia 2025)');
  }

  // 3. Divisi Panitia
  const divList = readAll(SHEETS.DIVISIONS);
  if (divList.length === 0) {
    const defaultDivs = [
      { name: 'Acara & Panggung', pic: 'Adisti Pratama', email: 'acara@eventflow.id', desc: 'Rundown panggung utama & keynote speakers' },
      { name: 'Logistik & Sound', pic: 'Hendra Kusuma', email: 'logistik@eventflow.id', desc: 'Sound system, lighting, videowall & rigging' },
      { name: 'Konsumsi & F&B', pic: 'Siti Rahmawati', email: 'konsumsi@eventflow.id', desc: 'Katering VIP, makan siang & coffee break' },
      { name: 'Publikasi & Desain', pic: 'Kevin Pratama', email: 'publikasi@eventflow.id', desc: 'Dokumentasi, Wall of Fame & ID Card' },
      { name: 'Keamanan & K3', pic: 'Bambang Irawan', email: 'keamanan@eventflow.id', desc: 'Prosedur K3, keamanan & posko medis' },
      { name: 'Registrasi & Tiket', pic: 'Nadia Salsabila', email: 'tiket@eventflow.id', desc: 'Turnstile check-in & barcode scanner' },
      { name: 'Sponsorship & Booth', pic: 'Reyhan Alamsyah', email: 'sponsor@eventflow.id', desc: 'Eksibitor pameran & mitra industri' }
    ];
    defaultDivs.forEach(d => {
      insertRow(SHEETS.DIVISIONS, {
        division_id: generateId(),
        event_id: 'EVT-2025-001',
        name: d.name,
        pic_name: d.pic,
        pic_email: d.email,
        description: d.desc,
        is_active: true,
        created_at: now()
      });
    });
    Logger.log('+ Seed 7 Divisi Panitia dibuat');
  }

  // 4. Kategori Tiket
  const ticketList = readAll(SHEETS.TICKETS);
  if (ticketList.length === 0) {
    const defaultTickets = [
      { name: 'Early Bird Pass', price: 250000, quota: 500, desc: 'Akses penuh seluruh plenary session + souvenir kit' },
      { name: 'Regular Tech Pass', price: 450000, quota: 1500, desc: 'Akses plenary + workshop hands-on Stage B' },
      { name: 'VIP Executive & Networking', price: 1250000, quota: 250, desc: 'Akses VIP lounge, reserved seat baris 1-3 & gala dinner' }
    ];
    defaultTickets.forEach(t => {
      insertRow(SHEETS.TICKETS, {
        ticket_id: generateId(),
        event_id: 'EVT-2025-001',
        name: t.name,
        description: t.desc,
        price: t.price,
        quota: t.quota,
        sold_count: 0,
        sale_start: now(),
        sale_end: '2025-11-27T23:59:59Z',
        is_free: false,
        status: STATUS.ACTIVE,
        created_at: now()
      });
    });
    Logger.log('+ Seed 3 Kategori Tiket dibuat');
  }
}
