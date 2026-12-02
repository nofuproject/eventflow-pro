// ============================================================
// Divisions.gs — Manajemen Divisi, Anggaran, & Wizard Setup Event
// ============================================================
//
// Modul ini menangani:
//   1. CRUD Divisi (Acara, Logistik, Humas, dll.)
//   2. Setup wizard langkah 2 — tambah divisi sekaligus batch
//   3. Alokasi & tracking anggaran per divisi
//   4. Publish event (wizard langkah akhir)
//   5. Toggle modul event (enable/disable fitur)
//
// Schema sheet yang dipakai (tambahkan ke SCHEMA di Database.gs):
//   divisions       : id, event_id, name, pic_name, pic_email, description, is_active, created_at
//   division_budgets: id, division_id, event_id, allocated_amount, spent_amount, notes, updated_at
//   event_modules   : id, event_id, module_code, is_enabled, settings_json, updated_at
// ============================================================

// ============================================================
// DIVISIONS — CRUD
// ============================================================

/**
 * Ambil semua divisi untuk suatu event.
 * Menyertakan data anggaran masing-masing divisi.
 */
function handleGetDivisions(data, session) {
  data = data || {};
  let event_id = data.event_id;
  if (!event_id) {
    const activeEvents = readAll(SHEETS.EVENTS).filter(e => e.status === STATUS.ACTIVE);
    event_id = activeEvents.length > 0 ? activeEvents[0].event_id : 'EVT-2025-001';
  }

  const divisions = findWhere(SHEETS.DIVISIONS, { event_id });
  const budgets   = findWhere(SHEETS.DIVISION_BUDGETS, { event_id });

  const enriched = divisions.map(div => {
    const budget = budgets.find(b => b.division_id === div.division_id) || {};
    return {
      ...div,
      allocated_amount: parseFloat(budget.allocated_amount) || 0,
      spent_amount:     parseFloat(budget.spent_amount)     || 0,
      serapan_pct: budget.allocated_amount > 0
        ? Math.round((parseFloat(budget.spent_amount) / parseFloat(budget.allocated_amount)) * 100)
        : 0,
    };
  });

  return { success: true, data: enriched };
}

/**
 * Tambah satu divisi baru ke event.
 */
function handleCreateDivision(data, session) {
  const { event_id, name, pic_name, pic_email } = data;
  if (!event_id || !name) {
    return jsonError('event_id dan name divisi wajib diisi.', 400);
  }

  // Cek event ada
  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  const divisionId = generateId();
  const division = {
    division_id:  divisionId,
    event_id,
    name:         name.trim(),
    pic_name:     pic_name  || '',
    pic_email:    pic_email || '',
    description:  data.description || '',
    is_active:    true,
    created_at:   now(),
  };

  insertRow(SHEETS.DIVISIONS, division);

  // Buat entri anggaran default (nol)
  insertRow(SHEETS.DIVISION_BUDGETS, {
    budget_id:        generateId(),
    division_id:      divisionId,
    event_id,
    allocated_amount: parseFloat(data.allocated_amount) || 0,
    spent_amount:     0,
    notes:            '',
    updated_at:       now(),
  });

  return { success: true, division, message: 'Divisi berhasil ditambahkan.' };
}

/**
 * Update data divisi.
 */
function handleUpdateDivision(data, session) {
  const { division_id } = data;
  if (!division_id) return jsonError('division_id wajib diisi.', 400);

  const existing = findOne(SHEETS.DIVISIONS, 'division_id', division_id);
  if (!existing) return jsonError('Divisi tidak ditemukan.', 404);

  const updatable = ['name', 'pic_name', 'pic_email', 'description', 'is_active'];
  const updates = {};
  updatable.forEach(f => { if (data[f] !== undefined) updates[f] = data[f]; });

  updateRow(SHEETS.DIVISIONS, 'division_id', division_id, updates);
  return { success: true, message: 'Divisi berhasil diupdate.' };
}

/**
 * Hapus divisi (hanya jika tidak ada tugas aktif).
 */
function handleDeleteDivision(data, session) {
  const { division_id } = data;
  if (!division_id) return jsonError('division_id wajib diisi.', 400);

  // Cek ada tasks
  const tasks = findWhere(SHEETS.TASKS, { division_id });
  if (tasks.length > 0) {
    return jsonError(`Tidak bisa hapus divisi yang masih punya ${tasks.length} tugas.`, 409);
  }

  deleteRow(SHEETS.DIVISIONS, 'division_id', division_id);
  deleteRow(SHEETS.DIVISION_BUDGETS, 'division_id', division_id);
  return { success: true, message: 'Divisi berhasil dihapus.' };
}

// ============================================================
// WIZARD — Setup Batch (Langkah 2: Panitia & Divisi)
// ============================================================

/**
 * Batch setup divisi dari wizard langkah 2.
 * Input: array divisi sekaligus (dari checkboxes wizard).
 *
 * @param {Object} data - { event_id, divisions: [{name, pic_name, pic_email}] }
 */
function handleSetupDivisions(data, session) {
  const { event_id, divisions } = data;

  if (!event_id) return jsonError('event_id wajib diisi.', 400);
  if (!divisions || !Array.isArray(divisions) || divisions.length === 0) {
    return jsonError('Minimal satu divisi harus diisi.', 400);
  }

  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  // Hapus divisi lama untuk event ini (jika ada — re-setup)
  const existingDivs = findWhere(SHEETS.DIVISIONS, { event_id });
  existingDivs.forEach(d => {
    deleteRow(SHEETS.DIVISIONS, 'division_id', d.division_id);
    deleteRow(SHEETS.DIVISION_BUDGETS, 'division_id', d.division_id);
  });

  const createdIds = [];

  divisions.forEach(div => {
    if (!div.name) return; // skip baris kosong

    const divisionId = generateId();
    insertRow(SHEETS.DIVISIONS, {
      division_id:  divisionId,
      event_id,
      name:         div.name.trim(),
      pic_name:     div.pic_name  || '',
      pic_email:    div.pic_email || '',
      description:  div.description || '',
      is_active:    true,
      created_at:   now(),
    });

    insertRow(SHEETS.DIVISION_BUDGETS, {
      budget_id:        generateId(),
      division_id:      divisionId,
      event_id,
      allocated_amount: 0,
      spent_amount:     0,
      notes:            '',
      updated_at:       now(),
    });

    createdIds.push(divisionId);
  });

  return {
    success: true,
    division_ids: createdIds,
    message: `${createdIds.length} divisi berhasil disimpan.`,
  };
}

// ============================================================
// WIZARD — Setup Anggaran & Tiket (Langkah 3)
// ============================================================

/**
 * Simpan alokasi anggaran per divisi + konfigurasi tiket sekaligus.
 * Dipanggil dari wizard langkah 3.
 *
 * @param {Object} data - {
 *   event_id,
 *   budgets: [{division_id, allocated_amount, notes}],
 *   tiers:   [{name, price, quota, description, sale_start, sale_end}]
 * }
 */
function handleSetupBudgetAndTickets(data, session) {
  const { event_id, budgets, tiers } = data;

  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  // --- Update anggaran divisi ---
  if (budgets && Array.isArray(budgets)) {
    budgets.forEach(b => {
      if (!b.division_id) return;

      const existing = findOne(SHEETS.DIVISION_BUDGETS, 'division_id', b.division_id);
      if (existing) {
        updateRow(SHEETS.DIVISION_BUDGETS, 'division_id', b.division_id, {
          allocated_amount: parseFloat(b.allocated_amount) || 0,
          notes:            b.notes || '',
          updated_at:       now(),
        });
      } else {
        // Buat baru jika belum ada
        insertRow(SHEETS.DIVISION_BUDGETS, {
          budget_id:        generateId(),
          division_id:      b.division_id,
          event_id,
          allocated_amount: parseFloat(b.allocated_amount) || 0,
          spent_amount:     0,
          notes:            b.notes || '',
          updated_at:       now(),
        });
      }
    });
  }

  // --- Buat tiket ---
  const createdTickets = [];
  if (tiers && Array.isArray(tiers)) {
    // Hapus tiket lama dulu untuk event ini
    const existingTickets = findWhere(SHEETS.TICKETS, { event_id });
    existingTickets.forEach(t => deleteRow(SHEETS.TICKETS, 'ticket_id', t.ticket_id));

    tiers.forEach(tier => {
      if (!tier.name) return;

      const price = parseFloat(tier.price) || 0;
      const ticket = {
        ticket_id:   generateId(),
        event_id,
        name:        tier.name.trim(),
        description: tier.description || '',
        price,
        quota:       parseInt(tier.quota)   || 0,
        sold_count:  0,
        sale_start:  tier.sale_start || '',
        sale_end:    tier.sale_end   || '',
        is_free:     price === 0,
        status:      STATUS.ACTIVE,
        created_at:  now(),
      };

      insertRow(SHEETS.TICKETS, ticket);
      createdTickets.push(ticket);
    });
  }

  return {
    success: true,
    message: 'Anggaran dan tiket berhasil disimpan.',
    tickets_created: createdTickets.length,
  };
}

// ============================================================
// PUBLISH EVENT
// ============================================================

/**
 * Publikasikan event (ubah status → PUBLISHED + generate slug final).
 * Hanya bisa dilakukan jika divisi & tiket sudah dikonfigurasi.
 */
function handlePublishEvent(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  if (event.status === 'published') {
    return jsonError('Event sudah dipublikasikan.', 409);
  }

  // Validasi kelengkapan
  const divisions = findWhere(SHEETS.DIVISIONS, { event_id });
  if (divisions.length === 0) {
    return jsonError('Tambahkan minimal satu divisi sebelum mempublikasikan event.', 400);
  }

  const tickets = findWhere(SHEETS.TICKETS, { event_id });
  if (tickets.length === 0) {
    return jsonError('Tambahkan minimal satu tipe tiket sebelum mempublikasikan event.', 400);
  }

  // Update ke PUBLISHED
  const slug = slugify(event.name) + '-' + event_id.slice(0, 6);
  updateRow(SHEETS.EVENTS, 'event_id', event_id, {
    status:     'published',
    slug,
    updated_at: now(),
  });

  const baseUrl = ScriptApp.getService().getUrl();
  const landingUrl = `${baseUrl}?page=public_event&slug=${slug}`;

  return {
    success: true,
    message: 'Event berhasil dipublikasikan!',
    landing_url: landingUrl,
    slug,
  };
}

// ============================================================
// MODUL TOGGLE — Enable/Disable fitur per event
// ============================================================

/**
 * Ambil konfigurasi modul yang aktif untuk suatu event.
 */
function handleGetModuleConfig(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const modules = findWhere(SHEETS.EVENT_MODULES, { event_id });

  // Default modul jika belum ada config
  const defaultModules = [
    { module_code: 'registrasi',    label: 'Registrasi & Tiket',   is_enabled: true  },
    { module_code: 'keuangan',      label: 'Keuangan & Payout',    is_enabled: true  },
    { module_code: 'checkin',       label: 'Check-in Hari-H',      is_enabled: true  },
    { module_code: 'jobdesk',       label: 'Job Desk & Tim',       is_enabled: true  },
    { module_code: 'vendor_sponsor',label: 'Vendor & Sponsor',     is_enabled: false },
    { module_code: 'expo_map',      label: 'Denah Booth Expo',     is_enabled: false },
    { module_code: 'whatsapp',      label: 'WhatsApp Campaign',    is_enabled: false },
    { module_code: 'volunteer',     label: 'Rekrutmen Volunteer',  is_enabled: false },
    { module_code: 'sertifikat',    label: 'E-Sertifikat & ID Card', is_enabled: true },
    { module_code: 'evaluasi',      label: 'Evaluasi & Wall of Fame', is_enabled: true },
    { module_code: 'lpj',           label: 'LPJ Digital',          is_enabled: false },
    { module_code: 'logistik',      label: 'Inventaris Logistik',  is_enabled: false },
    { module_code: 'rundown',       label: 'Rundown Acara',        is_enabled: false },
  ];

  const result = defaultModules.map(def => {
    const saved = modules.find(m => m.module_code === def.module_code);
    return saved
      ? { ...def, is_enabled: saved.is_enabled === true || saved.is_enabled === 'true',
          settings_json: saved.settings_json || '{}' }
      : { ...def, settings_json: '{}' };
  });

  return { success: true, data: result };
}

/**
 * Toggle satu modul ON/OFF untuk event tertentu.
 */
function handleToggleModule(data, session) {
  const { event_id, module_code, is_enabled } = data;
  if (!event_id || !module_code || is_enabled === undefined) {
    return jsonError('event_id, module_code, dan is_enabled wajib diisi.', 400);
  }

  const existing = findWhere(SHEETS.EVENT_MODULES, { event_id, module_code });

  if (existing.length > 0) {
    updateRow(SHEETS.EVENT_MODULES, 'module_id', existing[0].module_id, {
      is_enabled:    is_enabled,
      settings_json: data.settings_json || existing[0].settings_json || '{}',
      updated_at:    now(),
    });
  } else {
    insertRow(SHEETS.EVENT_MODULES, {
      module_id:     generateId(),
      event_id,
      module_code,
      is_enabled,
      settings_json: data.settings_json || '{}',
      updated_at:    now(),
    });
  }

  return {
    success: true,
    message: `Modul "${module_code}" ${is_enabled ? 'diaktifkan' : 'dinonaktifkan'}.`,
  };
}

// ============================================================
// ANGGARAN — Update spent_amount dari transaksi keuangan
// ============================================================

/**
 * Update spent_amount divisi ketika ada pengeluaran baru.
 * Dipanggil dari Finance.gs setelah create_finance_entry.
 *
 * @param {string} event_id
 * @param {string} division_id
 * @param {number} amount
 */
function updateDivisionSpent(event_id, division_id, amount) {
  if (!division_id) return;

  const budget = findOne(SHEETS.DIVISION_BUDGETS, 'division_id', division_id);
  if (!budget) return;

  const currentSpent = parseFloat(budget.spent_amount) || 0;
  updateRow(SHEETS.DIVISION_BUDGETS, 'division_id', division_id, {
    spent_amount: currentSpent + parseFloat(amount),
    updated_at:   now(),
  });
}

/**
 * Ambil laporan serapan anggaran seluruh divisi untuk satu event.
 */
function handleGetBudgetReport(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const divisions = findWhere(SHEETS.DIVISIONS, { event_id });
  const budgets   = findWhere(SHEETS.DIVISION_BUDGETS, { event_id });

  const totalAllocated = budgets.reduce((s, b) => s + (parseFloat(b.allocated_amount) || 0), 0);
  const totalSpent     = budgets.reduce((s, b) => s + (parseFloat(b.spent_amount)     || 0), 0);

  const report = divisions.map(div => {
    const budget = budgets.find(b => b.division_id === div.division_id) || {};
    const allocated = parseFloat(budget.allocated_amount) || 0;
    const spent     = parseFloat(budget.spent_amount)     || 0;
    return {
      division_id:      div.division_id,
      division_name:    div.name,
      pic_name:         div.pic_name,
      allocated_amount: allocated,
      spent_amount:     spent,
      sisa:             allocated - spent,
      serapan_pct:      allocated > 0 ? Math.round((spent / allocated) * 100) : 0,
      status: spent > allocated ? 'over_budget'
            : spent / allocated >= 0.9 ? 'at_risk'
            : 'on_track',
    };
  });

  return {
    success: true,
    summary: {
      total_allocated: totalAllocated,
      total_spent:     totalSpent,
      total_sisa:      totalAllocated - totalSpent,
      serapan_pct:     totalAllocated > 0
        ? Math.round((totalSpent / totalAllocated) * 100)
        : 0,
    },
    data: report,
  };
}
