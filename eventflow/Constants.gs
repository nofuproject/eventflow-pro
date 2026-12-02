// ============================================================
// Constants.gs — Konfigurasi Global EventFlow Pro
// JANGAN hardcode secrets di sini. Gunakan PropertiesService.
// ============================================================

/**
 * Ambil properti sensitif dari Script Properties.
 * Di Apps Script Editor: File → Project Properties → Script Properties
 *
 * Key yang harus di-set:
 *   SPREADSHEET_ID  → ID Google Spreadsheet database utama
 *   SECRET_KEY      → random string 32+ karakter untuk HMAC QR
 *   MIDTRANS_SERVER_KEY → Server key Midtrans
 *   MIDTRANS_CLIENT_KEY → Client key Midtrans
 *   WA_ACCESS_TOKEN → WhatsApp Cloud API Bearer token
 *   WA_PHONE_ID     → WhatsApp Phone Number ID
 */
const PROPS = PropertiesService.getScriptProperties();

const CONFIG = {
  // --- Database ---
  SPREADSHEET_ID: PROPS.getProperty('SPREADSHEET_ID') || '1LOsbvWlIk6_RAbsSOmDLkXQIYiHn3hFvRnVGlg8VcY0',
  SECRET_KEY:     PROPS.getProperty('SECRET_KEY')     || 'GANTI_INI_SEKARANG',

  // --- Payment Gateway ---
  MIDTRANS_SERVER_KEY: PROPS.getProperty('MIDTRANS_SERVER_KEY') || '',
  MIDTRANS_CLIENT_KEY: PROPS.getProperty('MIDTRANS_CLIENT_KEY') || '',
  MIDTRANS_IS_PRODUCTION: false,  // ubah ke true saat production

  // --- WhatsApp ---
  WA_ACCESS_TOKEN: PROPS.getProperty('WA_ACCESS_TOKEN') || '',
  WA_PHONE_ID:     PROPS.getProperty('WA_PHONE_ID')     || '',
  WA_API_VERSION:  'v20.0',

  // --- Session ---
  SESSION_DURATION_DAYS: 30,
  SESSION_COOKIE_KEY: 'ef_session',

  // --- OTP Payout ---
  OTP_EXPIRY_MINUTES: 5,

  // --- Pagination ---
  DEFAULT_PAGE_SIZE: 25,
};

// ---- Nama sheet (tab) di Google Spreadsheet ----
const SHEETS = {
  STAFF:                'staff_members',       // panitia, vendor, volunteer
  EVENTS:               'events',
  TICKETS:              'ticket_types',
  REGISTRATIONS:        'registrations',
  ATTENDEES:            'attendees',
  PAYMENTS:             'payments',
  VENDORS:              'vendors',
  VENDOR_BOOTHS:        'vendor_booths',
  JOB_DESKS:            'job_desks',
  ASSIGNMENTS:          'staff_assignments',
  FINANCE:              'finance_entries',
  PAYOUTS:              'payouts',
  WA_TEMPLATES:         'wa_templates',
  WA_BROADCASTS:        'wa_broadcasts',
  CERTIFICATES:         'certificates',
  ID_CARDS:             'id_cards',
  EVALUATIONS:          'evaluations',
  SESSIONS:             'active_sessions',     // session management

  // ---- Sheet baru (Divisions, Tasks, Evaluations, Gallery, Logistics, Rundown) ----
  DIVISIONS:            'divisions',
  DIVISION_BUDGETS:     'division_budgets',
  EVENT_MODULES:        'event_modules',
  TASKS:                'tasks',
  FEEDBACK_SURVEYS:     'feedback_surveys',
  GALLERY_PHOTOS:       'gallery_photos',
  LOGISTICS:            'logistics_inventory',
  RUNDOWN:              'rundown_sessions',
  VOLUNTEER_APPLICATIONS: 'volunteer_applications',
};

// ---- Role constants ----
const ROLES = {
  SUPER_ADMIN:  'super_admin',
  PANITIA_INTI: 'panitia_inti',
  KOORDINATOR:  'koordinator',
  ANGGOTA:      'anggota',
  VENDOR:       'vendor',
  VOLUNTEER:    'volunteer',
};

// ---- Status constants ----
const STATUS = {
  ACTIVE:    'active',
  INACTIVE:  'inactive',
  PENDING:   'pending',
  APPROVED:  'approved',
  REJECTED:  'rejected',
  PAID:      'paid',
  UNPAID:    'unpaid',
  CANCELLED: 'cancelled',
  CHECKED_IN:'checked_in',
};
