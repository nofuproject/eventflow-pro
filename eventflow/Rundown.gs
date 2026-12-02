// ============================================================
// Rundown.gs — Stage Command Center & Jadwal Acara Hari-H
// ============================================================
//
// Modul ini menangani:
//   1. CRUD sesi rundown (jadwal acara dengan urutan waktu)
//   2. Update status sesi: Upcoming → Live → Done
//   3. Tampilan Stage Command Center (auto-refresh tiap 60 detik)
//   4. Pembicara / narasumber per sesi
//   5. Jenis sesi: Plenary / Workshop / Break / Opening / Closing / dll.
//
// Schema sheet: rundown_sessions
//   session_id, event_id, title, description, speaker_name,
//   start_time, end_time, location, session_type, status,
//   notes, order_num, created_at
// ============================================================

// STATUS SESI RUNDOWN
const SESSION_STATUS = {
  UPCOMING: 'Upcoming',
  LIVE:     'Live',
  DONE:     'Done',
  CANCELLED:'Cancelled',
};

// TIPE SESI
const SESSION_TYPE = {
  OPENING:    'Opening',
  PLENARY:    'Plenary',
  WORKSHOP:   'Workshop',
  PANEL:      'Panel',
  BREAK:      'Break',
  NETWORKING: 'Networking',
  CLOSING:    'Closing',
  LAINNYA:    'Lainnya',
};

// ============================================================
// GET RUNDOWN
// ============================================================

/**
 * Ambil semua sesi rundown untuk satu event, diurutkan by order_num lalu start_time.
 */
function handleGetRundown(data, session) {
  const { event_id, status } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let sessions = findWhere(SHEETS.RUNDOWN, { event_id });

  if (status) sessions = sessions.filter(s => s.status === status);

  // Sort: order_num ascending, lalu start_time
  sessions.sort((a, b) => {
    const orderA = parseInt(a.order_num) || 999;
    const orderB = parseInt(b.order_num) || 999;
    if (orderA !== orderB) return orderA - orderB;
    return (a.start_time || '').localeCompare(b.start_time || '');
  });

  // Hitung sesi aktif (Live)
  const liveSession = sessions.find(s => s.status === SESSION_STATUS.LIVE) || null;
  const upcoming    = sessions.filter(s => s.status === SESSION_STATUS.UPCOMING);
  const done        = sessions.filter(s => s.status === SESSION_STATUS.DONE);

  return {
    success: true,
    data:    sessions,
    total:   sessions.length,
    live_session: liveSession,
    summary: {
      upcoming: upcoming.length,
      live:     liveSession ? 1 : 0,
      done:     done.length,
      cancelled: sessions.filter(s => s.status === SESSION_STATUS.CANCELLED).length,
    },
  };
}

// ============================================================
// CREATE RUNDOWN SESSION
// ============================================================

/**
 * Tambah sesi baru ke rundown.
 */
function handleCreateRundownSession(data, session) {
  const { event_id, title, start_time, end_time } = data;

  if (!event_id || !title || !start_time) {
    return jsonError('event_id, title, dan start_time wajib diisi.', 400);
  }

  // Hitung order_num (append ke akhir)
  const existing = findWhere(SHEETS.RUNDOWN, { event_id });
  const maxOrder = existing.reduce((max, s) => Math.max(max, parseInt(s.order_num) || 0), 0);

  const newSession = {
    session_id:   generateId(),
    event_id,
    title:        title.trim(),
    description:  data.description  || '',
    speaker_name: data.speaker_name || '',
    start_time,
    end_time:     end_time          || '',
    location:     data.location     || 'Main Stage',
    session_type: data.session_type || SESSION_TYPE.PLENARY,
    status:       SESSION_STATUS.UPCOMING,
    notes:        data.notes        || '',
    order_num:    maxOrder + 1,
    created_at:   now(),
  };

  insertRow(SHEETS.RUNDOWN, newSession);
  return { success: true, session: newSession, message: 'Sesi berhasil ditambahkan ke rundown.' };
}

// ============================================================
// UPDATE RUNDOWN SESSION
// ============================================================

/**
 * Update detail sesi rundown.
 */
function handleUpdateRundownSession(data, session) {
  const { session_id } = data;
  if (!session_id) return jsonError('session_id wajib diisi.', 400);

  const existing = findOne(SHEETS.RUNDOWN, 'session_id', session_id);
  if (!existing) return jsonError('Sesi tidak ditemukan.', 404);

  const updatable = ['title', 'description', 'speaker_name', 'start_time',
                     'end_time', 'location', 'session_type', 'notes', 'order_num'];
  const updates = {};
  updatable.forEach(f => { if (data[f] !== undefined) updates[f] = data[f]; });

  updateRow(SHEETS.RUNDOWN, 'session_id', session_id, updates);
  return { success: true, message: 'Sesi berhasil diupdate.' };
}

/**
 * Update status sesi (Upcoming → Live → Done).
 * Endpoint terpisah untuk kemudahan dari Stage Command Center.
 *
 * Aturan transisi:
 * - Hanya satu sesi boleh LIVE dalam satu event
 * - Jika set ke LIVE, sesi LIVE lain di-Done-kan otomatis
 */
function handleUpdateSessionStatus(data, session) {
  const { session_id, new_status } = data;
  if (!session_id || !new_status) {
    return jsonError('session_id dan new_status wajib diisi.', 400);
  }

  if (!Object.values(SESSION_STATUS).includes(new_status)) {
    return jsonError('Status tidak valid. Pilih: ' + Object.values(SESSION_STATUS).join(', '), 400);
  }

  const targetSession = findOne(SHEETS.RUNDOWN, 'session_id', session_id);
  if (!targetSession) return jsonError('Sesi tidak ditemukan.', 404);

  // Jika set ke LIVE → matikan sesi LIVE lain di event yang sama
  if (new_status === SESSION_STATUS.LIVE) {
    const allSessions = findWhere(SHEETS.RUNDOWN, { event_id: targetSession.event_id });
    allSessions
      .filter(s => s.status === SESSION_STATUS.LIVE && s.session_id !== session_id)
      .forEach(s => {
        updateRow(SHEETS.RUNDOWN, 'session_id', s.session_id, {
          status: SESSION_STATUS.DONE,
        });
      });
  }

  updateRow(SHEETS.RUNDOWN, 'session_id', session_id, { status: new_status });

  return {
    success: true,
    message: `Status sesi "${targetSession.title}" diubah ke "${new_status}".`,
    session_id,
    new_status,
  };
}

// ============================================================
// DELETE RUNDOWN SESSION
// ============================================================

function handleDeleteRundownSession(data, session) {
  const { session_id } = data;
  if (!session_id) return jsonError('session_id wajib diisi.', 400);

  const deleted = deleteRow(SHEETS.RUNDOWN, 'session_id', session_id);
  if (!deleted) return jsonError('Sesi tidak ditemukan.', 404);

  return { success: true, message: 'Sesi berhasil dihapus dari rundown.' };
}

/**
 * Reorder sesi rundown (batch update order_num).
 * @param {Object} data - { event_id, order: [{session_id, order_num}] }
 */
function handleReorderRundown(data, session) {
  const { event_id, order } = data;
  if (!event_id || !Array.isArray(order)) {
    return jsonError('event_id dan order[] wajib diisi.', 400);
  }

  order.forEach(item => {
    if (item.session_id && item.order_num !== undefined) {
      updateRow(SHEETS.RUNDOWN, 'session_id', item.session_id, {
        order_num: parseInt(item.order_num),
      });
    }
  });

  return { success: true, message: 'Urutan rundown berhasil diperbarui.' };
}
