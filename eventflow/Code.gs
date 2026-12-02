// ============================================================
// Code.gs — Entry Point Google Apps Script Web App
// EventFlow Pro Backend
// ============================================================
//
// DEPLOY:
//   1. Apps Script Editor → Deploy → New Deployment
//   2. Type: Web App
//   3. Execute as: Me
//   4. Who has access: Anyone  (atau "Anyone within [domain]" untuk internal)
//   5. Copy DEPLOYMENT URL → paste ke Config di login.html
//
// ROUTING:
//   GET  ?page=login          → halaman login
//   GET  ?page=dashboard      → dashboard utama
//   GET  ?page=...            → halaman lain
//   POST (action dispatcher)  → semua API call dari frontend
// ============================================================

// ============================================================
// doGet — Page Router
// ============================================================

function doGet(e) {
  // 1. Jika request memiliki parameter 'action', proses sebagai API GET
  if (e && e.parameter && e.parameter.action) {
    return handleGetApiRequest(e.parameter);
  }

  // 2. Jika bukan API, route ke halaman HTML
  const page = (e && e.parameter && e.parameter.page) ? e.parameter.page : 'login';

  try {
    switch (page) {
      case 'login':
        return serveHtmlPage('login');

      case 'dashboard':
        return serveHtmlPage('dashboard');

      case 'vendor_portal':
      case 'vendor':
      case 'vendor-sponsor':
        return serveHtmlPage('vendor-sponsor');

      case 'volunteer_portal':
      case 'volunteer':
      case 'public_volunteer':
        return serveHtmlPage('volunteer');

      case 'events':
      case 'event_detail':
      case 'buat-event':
        return serveHtmlPage('buat-event');

      case 'registrations':
      case 'tiket':
        return serveHtmlPage('tiket');

      case 'check_in':
      case 'checkin':
        return serveHtmlPage('checkin');

      case 'finance':
      case 'keuangan':
      case 'payout':
      case 'audit-log':
        return serveHtmlPage('keuangan');

      case 'staff':
      case 'panitia':
      case 'team-report':
        return serveHtmlPage('panitia');

      case 'jobdesk':
      case 'job-desk':
        return serveHtmlPage('job-desk');

      case 'broadcast':
      case 'whatsapp':
        return serveHtmlPage('broadcast');

      case 'certificates':
      case 'id-card':
      case 'kartu':
        return serveHtmlPage('id-card');

      case 'evaluation':
      case 'evaluasi':
      case 'feedback':
        return serveHtmlPage('feedback');

      case 'public_survey':
      case 'public-survey':
      case 'survey':
        return serveHtmlPage('public-survey');

      case 'settings':
      case 'payment-settings':
      case 'roles':
        return serveHtmlPage('settings');

      case 'public_register':
      case 'public-register':
        return serveHtmlPage('public-register');

      case 'expo-map':
      case 'denah':
        return serveHtmlPage('expo-map');

      case 'rundown':
        return serveHtmlPage('rundown');

      case 'logistik':
        return serveHtmlPage('logistik');

      case 'galeri':
      case 'wall-of-fame':
        return serveHtmlPage('galeri');

      case 'lpj':
        return serveHtmlPage('lpj');

      // ---- Halaman Publik ----
      case 'public_event':
      case 'public-event':
        return serveHtmlPage('public-event');

      case 'public_verify':
        return serveHtmlPage('public-verify');

      case 'public_certificate':
        return serveHtmlPage('public-certificate');

      case 'payment_success':
        return serveHtmlPage('payment-success');

      case 'payment_pending':
        return serveHtmlPage('payment-pending');

      case 'payment_error':
        return serveHtmlPage('payment-error');

      case 'reset-password':
        return serveHtmlPage('reset-password');

      case 'set-password':
        return serveHtmlPage('set-password');

      default:
        return serveHtmlPage('404');
    }
  } catch (err) {
    Logger.log('doGet error: ' + err.message);
    return HtmlService.createHtmlOutput(
      '<h1>500 - Server Error</h1><p>' + err.message + '</p>'
    );
  }
}

// ============================================================
// doPost — API Dispatcher
// ============================================================

// ============================================================
// handleGetApiRequest — GET API Dispatcher
// ============================================================

function handleGetApiRequest(params) {
  const action = params.action || '';
  let result;

  try {
    switch (action) {
      case 'get_events':
        result = handleGetEvents(params);
        break;
      case 'get_public_event':
        result = handleGetPublicEvent(params);
        break;
      case 'get_current_event':
        result = handleGetCurrentEvent(params);
        break;
      case 'get_event_detail':
        result = handleGetEventDetail(params);
        break;
      case 'get_tickets':
        result = handleGetTickets(params);
        break;
      case 'validate_promo_code':
        result = handleValidatePromoCode(params);
        break;
      case 'get_registrations':
        result = handleGetRegistrations(params);
        break;
      case 'get_checkin_stats':
        result = handleGetCheckinStats(params);
        break;
      case 'get_staff':
        result = handleGetStaff(params);
        break;
      case 'get_jobdesks':
        result = handleGetJobdesks(params);
        break;
      case 'get_finance_summary':
        result = handleGetFinanceSummary(params);
        break;
      case 'get_finance_entries':
        result = handleGetFinanceEntries(params);
        break;
      case 'get_payouts':
        result = handleGetPayouts(params);
        break;
      case 'get_wa_templates':
        result = handleGetWATemplates(params);
        break;
      case 'get_dashboard_stats':
        result = handleGetDashboardStats(params);
        break;
      case 'get_evaluations':
        result = handleGetEvaluations(params);
        break;
      case 'get_nps_summary':
        result = handleGetNPSSummary(params);
        break;
      case 'get_gallery':
        result = handleGetGallery(params);
        break;
      case 'get_divisions':
        result = handleGetDivisions(params);
        break;
      case 'get_tasks':
        result = handleGetTasks(params);
        break;
      case 'get_team_report':
        result = handleGetTeamReport(params);
        break;
      case 'get_logistics':
        result = handleGetLogistics(params);
        break;
      case 'get_rundown':
        result = handleGetRundown(params);
        break;
      case 'get_volunteers':
      case 'get_volunteer_applications':
        result = handleGetVolunteerApplications(params);
        break;
      case 'get_vendors':
        result = handleGetVendors(params);
        break;
      case 'verify_certificate':
        result = handleVerifyCertificate(params);
        break;
      case 'setup_database':
        result = setupDatabase();
        break;
      default:
        result = jsonError('Action GET tidak dikenal: ' + action, 404);
    }
  } catch (err) {
    Logger.log('GET API error [' + action + ']: ' + err.message);
    result = jsonError('Server error: ' + err.message, 500);
  }

  return jsonOutput(result);
}

function doPost(e) {
  let data = {};

  try {
    // Parse JSON body dengan fallback aman ke parameter form/query
    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        data = (e && e.parameter) ? e.parameter : {};
      }
    } else if (e && e.parameter) {
      data = e.parameter;
    }
  } catch (err) {
    data = (e && e.parameter) ? e.parameter : {};
  }

  // Jika parameter action ada di query string, gunakan sebagai fallback
  if (!data.action && e && e.parameter && e.parameter.action) {
    data.action = e.parameter.action;
  }

  const action = data.action || '';
  Logger.log('doPost action: ' + action);

  try {
    let result;

    switch (action) {
      // ---- AUTH ----
      case 'login':
        result = handleLogin(data);
        break;

      case 'logout':
        result = handleLogout(data);
        break;

      case 'verify_session':
        result = handleVerifySession(data);
        break;

      case 'request_password_reset':
        result = handleRequestPasswordReset(data);
        break;

      case 'confirm_password_reset':
      case 'set_new_password':
        result = handleConfirmPasswordReset(data);
        break;

      // ---- EVENTS ----
      case 'get_events':
        result = withAuth(data, handleGetEvents);
        break;

      case 'get_public_event':
        result = handleGetPublicEvent(data);
        break;

      case 'get_current_event':
        result = withAuth(data, handleGetCurrentEvent);
        break;

      case 'update_event_status':
        result = withAuth(data, handleUpdateEventStatus,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'save_form_config':
        result = withAuth(data, handleSaveFormConfig,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'subscribe_newsletter':
        result = handleSubscribeNewsletter(data);
        break;

      case 'create_event':
        result = withAuth(data, handleCreateEvent,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'update_event':
        result = withAuth(data, handleUpdateEvent,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'delete_event':
        result = withAuth(data, handleDeleteEvent,
          [ROLES.SUPER_ADMIN]);
        break;

      case 'get_event_detail':
        result = withAuth(data, handleGetEventDetail);
        break;

      // ---- TICKETS ----
      case 'get_tickets':
        result = withAuth(data, handleGetTickets);
        break;

      case 'create_ticket':
        result = withAuth(data, handleCreateTicket,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'update_ticket':
        result = withAuth(data, handleUpdateTicket,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- REGISTRATIONS ----
      case 'public_register':
      case 'register_participant':
        // Tidak perlu auth — pendaftaran publik
        result = handlePublicRegister(data);
        break;

      case 'validate_promo_code':
        result = handleValidatePromoCode(data);
        break;

      case 'get_registrations':
        result = withAuth(data, handleGetRegistrations);
        break;

      case 'get_registration_detail':
        result = withAuth(data, handleGetRegistrationDetail);
        break;

      case 'update_registration_status':
        result = withAuth(data, handleUpdateRegistrationStatus,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      // ---- CHECK-IN ----
      case 'checkin_qr':
        result = withAuth(data, handleCheckinQR);
        break;

      case 'checkin_manual':
        result = withAuth(data, handleCheckinManual);
        break;

      case 'get_checkin_stats':
        result = withAuth(data, handleGetCheckinStats);
        break;

      // ---- STAFF ----
      case 'get_staff':
        result = withAuth(data, handleGetStaff,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'create_staff':
        result = withAuth(data, handleCreateStaff,
          [ROLES.SUPER_ADMIN]);
        break;

      case 'update_staff':
        result = withAuth(data, handleUpdateStaff,
          [ROLES.SUPER_ADMIN]);
        break;

      case 'reset_staff_password':
        result = withAuth(data, handleResetStaffPassword,
          [ROLES.SUPER_ADMIN]);
        break;

      // ---- JOB DESK ----
      case 'get_jobdesks':
        result = withAuth(data, handleGetJobdesks);
        break;

      case 'create_jobdesk':
        result = withAuth(data, handleCreateJobdesk,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'assign_staff_to_jobdesk':
        result = withAuth(data, handleAssignStaff,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      // ---- FINANCE ----
      case 'get_finance_summary':
        result = withAuth(data, handleGetFinanceSummary,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'get_finance_entries':
        result = withAuth(data, handleGetFinanceEntries,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'create_finance_entry':
        result = withAuth(data, handleCreateFinanceEntry,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- PAYOUTS ----
      case 'get_payouts':
        result = withAuth(data, handleGetPayouts,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'request_payout':
        result = withAuth(data, handleRequestPayout,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'verify_payout_otp':
        result = withAuth(data, handleVerifyPayoutOTP,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- PAYMENTS (Midtrans webhook) ----
      case 'payment_webhook':
      case 'midtrans_webhook':
      case 'midtrans_notification':
        // Webhook Midtrans — TIDAK butuh session, tapi harus verify signature
        result = handlePaymentWebhook(data);
        break;

      // ---- BROADCAST WhatsApp ----
      case 'get_wa_templates':
        result = withAuth(data, handleGetWATemplates);
        break;

      case 'send_wa_broadcast':
        result = withAuth(data, handleSendWABroadcast,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- DASHBOARD ----
      case 'get_dashboard_stats':
        result = withAuth(data, handleGetDashboardStats);
        break;

      // ---- EVALUATIONS ----
      case 'submit_evaluation':
        // Publik — peserta submit evaluasi pakai token registrasi
        result = handleSubmitEvaluation(data);
        break;

      case 'get_evaluations':
        result = withAuth(data, handleGetEvaluations);
        break;

      case 'get_nps_summary':
        result = withAuth(data, handleGetNPSSummary);
        break;

      // ---- GALLERY (Wall of Fame) ----
      case 'get_gallery':
        result = withAuth(data, handleGetGallery);
        break;

      case 'update_photo_status':
        result = withAuth(data, handleUpdatePhotoStatus,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- CERTIFICATES ----
      case 'verify_certificate':
        // Publik — verifikasi keaslian sertifikat
        result = handleVerifyCertificate(data);
        break;

      case 'generate_certificate':
        result = withAuth(data, handleGenerateCertificate,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'batch_generate_certificates':
        result = withAuth(data, handleBatchGenerateCertificates,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'generate_id_cards':
        result = withAuth(data, handleGenerateIdCards,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- DIVISIONS & WIZARD ----
      case 'get_divisions':
        result = withAuth(data, handleGetDivisions);
        break;

      case 'create_division':
        result = withAuth(data, handleCreateDivision,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'update_division':
        result = withAuth(data, handleUpdateDivision,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'delete_division':
        result = withAuth(data, handleDeleteDivision,
          [ROLES.SUPER_ADMIN]);
        break;

      case 'setup_divisions':
        // Wizard step 2: batch insert divisi
        result = withAuth(data, handleSetupDivisions,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'setup_budget_tickets':
        // Wizard step 3: anggaran + tiket
        result = withAuth(data, handleSetupBudgetAndTickets,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'publish_event':
        result = withAuth(data, handlePublishEvent,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'get_budget_report':
        result = withAuth(data, handleGetBudgetReport,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- MODULE TOGGLE ----
      case 'get_module_config':
        result = withAuth(data, handleGetModuleConfig);
        break;

      case 'toggle_module':
        result = withAuth(data, handleToggleModule,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- TASKS (Job Desk + Kanban) ----
      case 'get_tasks':
        result = withAuth(data, handleGetTasks);
        break;

      case 'create_task':
        result = withAuth(data, handleCreateTask,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'update_task':
        result = withAuth(data, handleUpdateTask,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR, ROLES.ANGGOTA]);
        break;

      case 'update_task_status':
        result = withAuth(data, handleUpdateTaskStatus,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR, ROLES.ANGGOTA]);
        break;

      case 'assign_task':
        result = withAuth(data, handleAssignTask,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'delete_task':
        result = withAuth(data, handleDeleteTask,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      case 'get_team_report':
        result = withAuth(data, handleGetTeamReport);
        break;

      // ---- LOGISTICS (Inventaris Hari-H) ----
      case 'get_logistics':
        result = withAuth(data, handleGetLogistics);
        break;

      case 'create_asset':
        result = withAuth(data, handleCreateAsset,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'update_asset':
        result = withAuth(data, handleUpdateAsset,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR, ROLES.ANGGOTA]);
        break;

      case 'move_asset_location':
        result = withAuth(data, handleMoveAssetLocation,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR, ROLES.ANGGOTA]);
        break;

      case 'delete_asset':
        result = withAuth(data, handleDeleteAsset,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- RUNDOWN (Stage Command Center) ----
      case 'get_rundown':
        result = withAuth(data, handleGetRundown);
        break;

      case 'create_rundown_session':
        result = withAuth(data, handleCreateRundownSession,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'update_rundown_session':
        result = withAuth(data, handleUpdateRundownSession,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'update_session_status':
        result = withAuth(data, handleUpdateSessionStatus,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR, ROLES.ANGGOTA]);
        break;

      case 'delete_rundown_session':
        result = withAuth(data, handleDeleteRundownSession,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- VOLUNTEER ----
      case 'apply_volunteer':
        // Publik — form pendaftaran volunteer
        result = handleApplyVolunteer(data);
        break;

      case 'get_volunteers':
      case 'get_volunteer_applications':
        result = withAuth(data, handleGetVolunteerApplications,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'export_volunteers':
        result = withAuth(data, handleExportVolunteers,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'update_volunteer_status':
        result = withAuth(data, handleUpdateVolunteerStatus,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI, ROLES.KOORDINATOR]);
        break;

      case 'batch_update_volunteers':
        result = withAuth(data, handleBatchUpdateVolunteers,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- VENDORS ----
      case 'get_vendors':
        result = withAuth(data, handleGetVendors);
        break;

      case 'create_vendor':
        result = withAuth(data, handleCreateVendor,
          [ROLES.SUPER_ADMIN, ROLES.PANITIA_INTI]);
        break;

      // ---- DATABASE SETUP ----
      case 'setup_database':
        result = setupDatabase();
        break;

      default:
        result = jsonError('Action tidak dikenal: ' + action, 404);
    }

    return jsonOutput(result);

  } catch (err) {
    Logger.log('doPost error [' + action + ']: ' + err.message + '\n' + err.stack);
    return jsonOutput(jsonError('Server error: ' + err.message, 500));
  }
}

// ============================================================
// Helper: Serve HTML Page
// ============================================================

/**
 * Load file HTML dari project dan return sebagai HtmlOutput.
 * Nama file HTML di project: login.html, dashboard.html, dst.
 *
 * @param {string} pageName
 * @returns {GoogleAppsScript.HTML.HtmlOutput}
 */
function serveHtmlPage(pageName) {
  try {
    const template = HtmlService.createTemplateFromFile(pageName);

    // Inject variabel ke template (tersedia di HTML sebagai <?= SCRIPT_URL ?>)
    template.SCRIPT_URL   = ScriptApp.getService().getUrl();
    template.PAGE_NAME    = pageName;
    template.APP_VERSION  = '1.0.0';

    return template.evaluate()
      .setTitle('EventFlow Pro — ' + pageName)
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (htmlErr) {
    // Fallback jika file HTML belum ada
    return HtmlService.createHtmlOutput(
      '<h2>Halaman "' + pageName + '" belum dibuat.</h2>' +
      '<p>Tambahkan file <code>' + pageName + '.html</code> ke project Apps Script.</p>'
    );
  }
}

// ============================================================
// Helper: JSON Response
// ============================================================

/**
 * Wrap object ke ContentService JSON response.
 * @param {Object} obj
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function jsonOutput(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Buat error response standar.
 * @param {string} message
 * @param {number} [code]
 * @returns {Object}
 */
function jsonError(message, code) {
  return {
    success: false,
    error:   message,
    code:    code || 400,
  };
}

// ============================================================
// include() — untuk HtmlService template partials
// ============================================================

/**
 * Digunakan di file HTML dengan: <?!= include('_header') ?>
 * @param {string} filename
 * @returns {string}
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
