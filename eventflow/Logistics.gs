// ============================================================
// Logistics.gs — Inventaris Aset & Manajemen Logistik Hari-H
// ============================================================
//
// Modul ini menangani:
//   1. CRUD aset/peralatan (meja, kursi, sound system, dll.)
//   2. Tracking status aset: Tersedia / Digunakan / Rusak / Hilang
//   3. Perpindahan lokasi/rak penyimpanan
//   4. Kategori aset: Elektronik / Furnitur / Konsumsi / dll.
//   5. Checklist kebutuhan hari-H per divisi
//
// Schema sheet: logistics_inventory
//   asset_id, event_id, name, category, quantity, unit,
//   location, status, assigned_to, notes, created_at, updated_at
// ============================================================

// STATUS ASET
const ASSET_STATUS = {
  TERSEDIA:  'Tersedia',
  DIGUNAKAN: 'Digunakan',
  RUSAK:     'Rusak',
  HILANG:    'Hilang',
  DIKEMBALIKAN: 'Dikembalikan',
};

// ============================================================
// GET LOGISTICS
// ============================================================

/**
 * Ambil semua aset untuk satu event.
 * Filter opsional: category, status, location.
 */
function handleGetLogistics(data, session) {
  const { event_id, category, status, location, search } = data;

  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  let assets = findWhere(SHEETS.LOGISTICS, { event_id });

  if (category) assets = assets.filter(a => a.category === category);
  if (status)   assets = assets.filter(a => a.status   === status);
  if (location) assets = assets.filter(a =>
    a.location.toLowerCase().includes(location.toLowerCase())
  );
  if (search) {
    const q = search.toLowerCase();
    assets = assets.filter(a =>
      a.name.toLowerCase().includes(q) ||
      (a.notes || '').toLowerCase().includes(q)
    );
  }

  assets.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

  // Hitung summary per status
  const summary = {};
  Object.values(ASSET_STATUS).forEach(s => {
    summary[s] = assets.filter(a => a.status === s)
      .reduce((total, a) => total + (parseInt(a.quantity) || 0), 0);
  });

  return {
    success: true,
    data: assets,
    total: assets.length,
    summary,
  };
}

// ============================================================
// CREATE ASSET
// ============================================================

/**
 * Tambah aset baru ke inventaris event.
 */
function handleCreateAsset(data, session) {
  const { event_id, name, category, quantity, unit, location } = data;

  if (!event_id || !name || !quantity) {
    return jsonError('event_id, name, dan quantity wajib diisi.', 400);
  }

  const asset = {
    asset_id:    generateId(),
    event_id,
    name:        name.trim(),
    category:    category    || 'Lain-lain',
    quantity:    parseInt(quantity) || 1,
    unit:        unit        || 'unit',
    location:    location    || 'Gudang Utama',
    status:      ASSET_STATUS.TERSEDIA,
    assigned_to: data.assigned_to || '',
    notes:       data.notes       || '',
    created_at:  now(),
    updated_at:  now(),
  };

  insertRow(SHEETS.LOGISTICS, asset);
  return { success: true, asset, message: 'Aset berhasil ditambahkan ke inventaris.' };
}

// ============================================================
// UPDATE ASSET
// ============================================================

/**
 * Update detail aset (nama, kategori, jumlah, catatan).
 */
function handleUpdateAsset(data, session) {
  const { asset_id } = data;
  if (!asset_id) return jsonError('asset_id wajib diisi.', 400);

  const existing = findOne(SHEETS.LOGISTICS, 'asset_id', asset_id);
  if (!existing) return jsonError('Aset tidak ditemukan.', 404);

  const updatable = ['name', 'category', 'quantity', 'unit', 'location',
                     'status', 'assigned_to', 'notes'];
  const updates = { updated_at: now() };
  updatable.forEach(f => { if (data[f] !== undefined) updates[f] = data[f]; });

  updateRow(SHEETS.LOGISTICS, 'asset_id', asset_id, updates);
  return { success: true, message: 'Data aset berhasil diupdate.' };
}

/**
 * Pindahkan aset ke lokasi/rak baru.
 * Ini endpoint khusus untuk modal "Pindah Lokasi" di UI.
 */
function handleMoveAssetLocation(data, session) {
  const { asset_id, new_location, notes } = data;
  if (!asset_id || !new_location) {
    return jsonError('asset_id dan new_location wajib diisi.', 400);
  }

  const existing = findOne(SHEETS.LOGISTICS, 'asset_id', asset_id);
  if (!existing) return jsonError('Aset tidak ditemukan.', 404);

  const oldLocation = existing.location;

  updateRow(SHEETS.LOGISTICS, 'asset_id', asset_id, {
    location:   new_location,
    notes:      notes ? `[Dipindah dari ${oldLocation}] ${notes}` : `Dipindah dari ${oldLocation}`,
    updated_at: now(),
  });

  return {
    success:      true,
    message:      `Aset berhasil dipindahkan dari "${oldLocation}" ke "${new_location}".`,
    asset_id,
    old_location: oldLocation,
    new_location,
  };
}

// ============================================================
// DELETE ASSET
// ============================================================

function handleDeleteAsset(data, session) {
  const { asset_id } = data;
  if (!asset_id) return jsonError('asset_id wajib diisi.', 400);

  const deleted = deleteRow(SHEETS.LOGISTICS, 'asset_id', asset_id);
  if (!deleted) return jsonError('Aset tidak ditemukan.', 404);

  return { success: true, message: 'Aset berhasil dihapus dari inventaris.' };
}
