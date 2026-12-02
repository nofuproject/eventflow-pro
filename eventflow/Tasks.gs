// ============================================================
// Tasks.gs — Job Desk, Kanban Board & Laporan Kinerja Tim
// ============================================================
//
// Modul ini menangani:
//   1. CRUD Tugas per Divisi (title, priority, due_date, assignee)
//   2. Status kanban: TODO → IN_PROGRESS → REVIEW → DONE
//   3. Prioritas: LOW / MEDIUM / HIGH / URGENT
//   4. Laporan kinerja tim (% selesai per divisi, overdue tracking)
//   5. Checklist sub-task per tugas (opsional)
//
// Schema sheet (tambahkan ke SCHEMA di Database.gs):
//   tasks: task_id, event_id, division_id, title, description,
//          status, priority, due_date, assignee_staff_id,
//          assignee_name, created_by, created_at, updated_at, notes
// ============================================================

// STATUS TASK CONSTANTS
const TASK_STATUS = {
  TODO:        'TODO',
  IN_PROGRESS: 'IN_PROGRESS',
  REVIEW:      'REVIEW',
  DONE:        'DONE',
};

const TASK_PRIORITY = {
  LOW:    'LOW',
  MEDIUM: 'MEDIUM',
  HIGH:   'HIGH',
  URGENT: 'URGENT',
};

// ============================================================
// GET TASKS
// ============================================================

/**
 * Ambil semua tugas untuk satu event, dengan filter opsional.
 * Bisa di-group berdasarkan division_id atau status (kanban).
 *
 * @param {Object} data - { event_id, division_id?, status?, priority?, assignee_staff_id?, view? }
 * view: 'list' | 'kanban' | 'report'
 */
function handleGetTasks(data, session) {
  const { event_id, division_id, status, priority, assignee_staff_id, view = 'list' } = data;

  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let tasks = findWhere(SHEETS.TASKS, { event_id });

  // Filter
  if (division_id)        tasks = tasks.filter(t => t.division_id === division_id);
  if (status)             tasks = tasks.filter(t => t.status === status);
  if (priority)           tasks = tasks.filter(t => t.priority === priority);
  if (assignee_staff_id)  tasks = tasks.filter(t => t.assignee_staff_id === assignee_staff_id);

  // Tambahkan flag overdue
  const nowMs = Date.now();
  tasks = tasks.map(t => ({
    ...t,
    is_overdue: t.due_date && t.status !== TASK_STATUS.DONE
      && new Date(t.due_date).getTime() < nowMs,
  }));

  // Format output berdasarkan view
  if (view === 'kanban') {
    return {
      success: true,
      kanban: {
        [TASK_STATUS.TODO]:        tasks.filter(t => t.status === TASK_STATUS.TODO),
        [TASK_STATUS.IN_PROGRESS]: tasks.filter(t => t.status === TASK_STATUS.IN_PROGRESS),
        [TASK_STATUS.REVIEW]:      tasks.filter(t => t.status === TASK_STATUS.REVIEW),
        [TASK_STATUS.DONE]:        tasks.filter(t => t.status === TASK_STATUS.DONE),
      },
      total: tasks.length,
    };
  }

  if (view === 'report') {
    return buildTaskReport(event_id, tasks);
  }

  // Default list view — sort by priority lalu due_date
  const priorityOrder = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  tasks.sort((a, b) => {
    const pa = priorityOrder[a.priority] ?? 9;
    const pb = priorityOrder[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    if (a.due_date && b.due_date) return new Date(a.due_date) - new Date(b.due_date);
    return 0;
  });

  return { success: true, data: tasks, total: tasks.length };
}

// ============================================================
// CREATE TASK
// ============================================================

/**
 * Buat tugas baru untuk divisi tertentu.
 */
function handleCreateTask(data, session) {
  const { event_id, division_id, title, priority = 'MEDIUM', due_date } = data;

  if (!event_id || !division_id || !title) {
    return jsonError('event_id, division_id, dan title wajib diisi.', 400);
  }

  // Validasi division ada
  const division = findOne(SHEETS.DIVISIONS, 'division_id', division_id);
  if (!division) return jsonError('Divisi tidak ditemukan.', 404);

  // Validasi priority
  if (!Object.values(TASK_PRIORITY).includes(priority)) {
    return jsonError('Priority tidak valid. Pilih: LOW, MEDIUM, HIGH, URGENT.', 400);
  }

  const task = {
    task_id:           generateId(),
    event_id,
    division_id,
    title:             title.trim(),
    description:       data.description || '',
    status:            TASK_STATUS.TODO,
    priority,
    due_date:          due_date || '',
    assignee_staff_id: data.assignee_staff_id || '',
    assignee_name:     data.assignee_name     || '',
    created_by:        session.staff_id,
    created_at:        now(),
    updated_at:        now(),
    notes:             data.notes || '',
  };

  insertRow(SHEETS.TASKS, task);
  return { success: true, task, message: 'Tugas berhasil ditambahkan.' };
}

// ============================================================
// UPDATE TASK
// ============================================================

/**
 * Update detail tugas (title, description, priority, due_date, assignee).
 */
function handleUpdateTask(data, session) {
  const { task_id } = data;
  if (!task_id) return jsonError('task_id wajib diisi.', 400);

  const existing = findOne(SHEETS.TASKS, 'task_id', task_id);
  if (!existing) return jsonError('Tugas tidak ditemukan.', 404);

  const updatable = ['title', 'description', 'priority', 'due_date',
                     'assignee_staff_id', 'assignee_name', 'notes'];
  const updates = { updated_at: now() };
  updatable.forEach(f => { if (data[f] !== undefined) updates[f] = data[f]; });

  updateRow(SHEETS.TASKS, 'task_id', task_id, updates);
  return { success: true, message: 'Tugas berhasil diupdate.' };
}

/**
 * Update status task saja (untuk drag-and-drop kanban atau klik tombol).
 * Ini endpoint tersendiri agar lebih cepat dari frontend.
 */
function handleUpdateTaskStatus(data, session) {
  const { task_id, new_status } = data;
  if (!task_id || !new_status) {
    return jsonError('task_id dan new_status wajib diisi.', 400);
  }

  if (!Object.values(TASK_STATUS).includes(new_status)) {
    return jsonError('Status tidak valid. Pilih: TODO, IN_PROGRESS, REVIEW, DONE.', 400);
  }

  const existing = findOne(SHEETS.TASKS, 'task_id', task_id);
  if (!existing) return jsonError('Tugas tidak ditemukan.', 404);

  updateRow(SHEETS.TASKS, 'task_id', task_id, {
    status:     new_status,
    updated_at: now(),
  });

  return {
    success: true,
    message: `Status tugas diubah ke "${new_status}".`,
    task_id,
    new_status,
  };
}

/**
 * Assign/reassign tugas ke staff tertentu.
 */
function handleAssignTask(data, session) {
  const { task_id, staff_id } = data;
  if (!task_id || !staff_id) return jsonError('task_id dan staff_id wajib diisi.', 400);

  const staff = findOne(SHEETS.STAFF, 'staff_id', staff_id);
  if (!staff) return jsonError('Staff tidak ditemukan.', 404);

  updateRow(SHEETS.TASKS, 'task_id', task_id, {
    assignee_staff_id: staff_id,
    assignee_name:     staff.full_name,
    updated_at:        now(),
  });

  return { success: true, message: `Tugas berhasil di-assign ke ${staff.full_name}.` };
}

// ============================================================
// DELETE TASK
// ============================================================

function handleDeleteTask(data, session) {
  const { task_id } = data;
  if (!task_id) return jsonError('task_id wajib diisi.', 400);

  const deleted = deleteRow(SHEETS.TASKS, 'task_id', task_id);
  if (!deleted) return jsonError('Tugas tidak ditemukan.', 404);

  return { success: true, message: 'Tugas berhasil dihapus.' };
}

// ============================================================
// LAPORAN KINERJA TIM
// ============================================================

/**
 * Build laporan kinerja per divisi untuk view 'report'.
 * Dihitung dari tasks yang ada.
 *
 * @param {string} event_id
 * @param {Array} tasks  — sudah difilter ke event
 * @returns {Object}
 */
function buildTaskReport(event_id, tasks) {
  const divisions = findWhere(SHEETS.DIVISIONS, { event_id });
  const nowMs     = Date.now();

  const divisionReport = divisions.map(div => {
    const divTasks  = tasks.filter(t => t.division_id === div.division_id);
    const done      = divTasks.filter(t => t.status === TASK_STATUS.DONE).length;
    const overdue   = divTasks.filter(t =>
      t.due_date && t.status !== TASK_STATUS.DONE
      && new Date(t.due_date).getTime() < nowMs
    ).length;

    return {
      division_id:   div.division_id,
      division_name: div.name,
      pic_name:      div.pic_name,
      total_tasks:   divTasks.length,
      done,
      in_progress:   divTasks.filter(t => t.status === TASK_STATUS.IN_PROGRESS).length,
      todo:          divTasks.filter(t => t.status === TASK_STATUS.TODO).length,
      review:        divTasks.filter(t => t.status === TASK_STATUS.REVIEW).length,
      overdue,
      completion_pct: divTasks.length > 0
        ? Math.round((done / divTasks.length) * 100)
        : 0,
      status: overdue > 0 ? 'at_risk'
            : done === divTasks.length && divTasks.length > 0 ? 'done'
            : 'on_track',
    };
  });

  const totalTasks = tasks.length;
  const totalDone  = tasks.filter(t => t.status === TASK_STATUS.DONE).length;

  return {
    success: true,
    summary: {
      total_tasks:    totalTasks,
      total_done:     totalDone,
      total_overdue:  tasks.filter(t =>
        t.due_date && t.status !== TASK_STATUS.DONE
        && new Date(t.due_date).getTime() < nowMs
      ).length,
      overall_completion_pct: totalTasks > 0
        ? Math.round((totalDone / totalTasks) * 100)
        : 0,
    },
    divisions: divisionReport,
  };
}

/**
 * Shortcut: langsung ambil laporan kinerja untuk satu event.
 */
function handleGetTeamReport(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const tasks = findWhere(SHEETS.TASKS, { event_id });
  return buildTaskReport(event_id, tasks);
}
