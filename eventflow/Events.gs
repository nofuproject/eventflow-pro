// ============================================================
// Events.gs — CRUD Event & Tiket
// ============================================================

// ---- GET EVENTS ----

function handleGetEvents(data, session) {
  const { event_id, status, page = 1, limit = CONFIG.DEFAULT_PAGE_SIZE } = data;

  let events = readAll(SHEETS.EVENTS);

  // Filter
  if (status) events = events.filter(e => e.status === status);
  if (event_id) {
    const ev = events.find(e => e.event_id === event_id);
    return { success: true, event: ev || null };
  }

  // Urutkan terbaru dulu
  events.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  // Pagination
  const total  = events.length;
  const offset = (page - 1) * limit;
  const items  = events.slice(offset, offset + limit);

  return {
    success: true,
    data:    items,
    meta:    { total, page, limit, total_pages: Math.ceil(total / limit) },
  };
}

// ---- GET EVENT DETAIL (dengan stats) ----

function handleGetEventDetail(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const event = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!event) return jsonError('Event tidak ditemukan.', 404);

  const tickets = findWhere(SHEETS.TICKETS, { event_id });
  const registrations = findWhere(SHEETS.REGISTRATIONS, { event_id });

  const paidRegs   = registrations.filter(r => r.payment_status === STATUS.PAID);
  const checkedIn  = registrations.filter(r => r.check_in_status === STATUS.CHECKED_IN);

  const revenue = paidRegs.reduce((sum, r) => {
    const ticket = tickets.find(t => t.ticket_id === r.ticket_id);
    return sum + (ticket ? parseFloat(ticket.price) || 0 : 0);
  }, 0);

  return {
    success: true,
    event,
    tickets,
    stats: {
      total_registrations: registrations.length,
      paid:         paidRegs.length,
      checked_in:   checkedIn.length,
      revenue,
    },
  };
}

// ---- CREATE EVENT ----

function handleCreateEvent(data, session) {
  const required = ['name', 'venue_name', 'start_date', 'end_date'];
  for (const f of required) {
    if (!data[f]) return jsonError(`Field '${f}' wajib diisi.`, 400);
  }

  const event = {
    event_id:          generateId(),
    name:              data.name,
    slug:              slugify(data.name) + '-' + Date.now(),
    description:       data.description       || '',
    category:          data.category          || 'conference',
    venue_name:        data.venue_name,
    venue_address:     data.venue_address      || '',
    city:              data.city               || '',
    province:          data.province           || '',
    start_date:        data.start_date,
    end_date:          data.end_date,
    start_time:        data.start_time         || '08:00',
    end_time:          data.end_time           || '17:00',
    banner_url:        data.banner_url         || '',
    logo_url:          data.logo_url           || '',
    status:            STATUS.ACTIVE,
    max_attendees:     data.max_attendees      || 0,
    organizer_staff_id: session.staff_id,
    created_at:        now(),
    updated_at:        now(),
  };

  insertRow(SHEETS.EVENTS, event);
  return { success: true, event, message: 'Event berhasil dibuat.' };
}

// ---- UPDATE EVENT ----

function handleUpdateEvent(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const existing = findOne(SHEETS.EVENTS, 'event_id', event_id);
  if (!existing) return jsonError('Event tidak ditemukan.', 404);

  const updatable = [
    'name', 'description', 'category',
    'venue_name', 'venue_address', 'city', 'province',
    'start_date', 'end_date', 'start_time', 'end_time',
    'banner_url', 'logo_url', 'status', 'max_attendees',
  ];

  const updates = { updated_at: now() };
  updatable.forEach(f => {
    if (data[f] !== undefined) updates[f] = data[f];
  });

  updateRow(SHEETS.EVENTS, 'event_id', event_id, updates);
  return { success: true, message: 'Event berhasil diupdate.' };
}

// ---- DELETE EVENT ----

function handleDeleteEvent(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  // Cek ada registrasi
  const regs = findWhere(SHEETS.REGISTRATIONS, { event_id });
  if (regs.length > 0) {
    return jsonError(
      `Tidak bisa hapus event yang sudah ada ${regs.length} pendaftar. Ubah status ke "cancelled" dahulu.`,
      409
    );
  }

  const deleted = deleteRow(SHEETS.EVENTS, 'event_id', event_id);
  if (!deleted) return jsonError('Event tidak ditemukan.', 404);

  // Hapus tiket terkait
  const tickets = findWhere(SHEETS.TICKETS, { event_id });
  tickets.forEach(t => deleteRow(SHEETS.TICKETS, 'ticket_id', t.ticket_id));

  return { success: true, message: 'Event berhasil dihapus.' };
}

// ---- TICKETS ----

function handleGetTickets(data, session) {
  const { event_id } = data;
  if (!event_id) return jsonError('event_id wajib diisi.', 400);

  const tickets = findWhere(SHEETS.TICKETS, { event_id });
  return { success: true, data: tickets };
}

function handleCreateTicket(data, session) {
  const { event_id, name, price, quota } = data;
  if (!event_id || !name) return jsonError('event_id dan name wajib diisi.', 400);

  const ticket = {
    ticket_id:   generateId(),
    event_id,
    name,
    description: data.description || '',
    price:       parseFloat(price)  || 0,
    quota:       parseInt(quota)    || 0,
    sold_count:  0,
    sale_start:  data.sale_start    || '',
    sale_end:    data.sale_end      || '',
    is_free:     (parseFloat(price) || 0) === 0,
    status:      STATUS.ACTIVE,
    created_at:  now(),
  };

  insertRow(SHEETS.TICKETS, ticket);
  return { success: true, ticket, message: 'Tiket berhasil dibuat.' };
}

function handleUpdateTicket(data, session) {
  const { ticket_id } = data;
  if (!ticket_id) return jsonError('ticket_id wajib diisi.', 400);

  const existing = findOne(SHEETS.TICKETS, 'ticket_id', ticket_id);
  if (!existing) return jsonError('Tiket tidak ditemukan.', 404);

  const updates = {};
  ['name', 'description', 'price', 'quota', 'sale_start', 'sale_end', 'status']
    .forEach(f => { if (data[f] !== undefined) updates[f] = data[f]; });

  updateRow(SHEETS.TICKETS, 'ticket_id', ticket_id, updates);
  return { success: true, message: 'Tiket berhasil diupdate.' };
}

// ---- UTILITY ----

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

// ---- GET PUBLIC EVENT (Bisa via slug atau event_id) ----

function handleGetPublicEvent(data) {
  const slug = (data.slug || '').trim();
  const eventId = (data.event_id || '').trim();

  const allEvents = readAll(SHEETS.EVENTS);
  let ev = null;

  if (slug) {
    ev = allEvents.find(e => (e.slug === slug) || (slugify(e.nama_event || e.name || '') === slug));
  }
  if (!ev && eventId) {
    ev = allEvents.find(e => e.event_id === eventId);
  }
  if (!ev) {
    // Fallback ke event aktif pertama
    ev = allEvents.find(e => e.status === STATUS.ACTIVE) || allEvents[0];
  }

  if (!ev) {
    return jsonError('Event tidak ditemukan.', 404);
  }

  const tickets = findWhere(SHEETS.TICKETS, { event_id: ev.event_id })
    .filter(t => t.status === STATUS.ACTIVE);

  return {
    success: true,
    event: ev,
    tickets
  };
}

// ---- GET CURRENT EVENT (Untuk dashboard & panel staff) ----

function handleGetCurrentEvent(data, session) {
  const eventId = data.event_id || '';
  const allEvents = readAll(SHEETS.EVENTS);
  let ev = null;

  if (eventId) {
    ev = allEvents.find(e => e.event_id === eventId);
  }
  if (!ev) {
    ev = allEvents.find(e => e.status === STATUS.ACTIVE) || allEvents[0];
  }

  return {
    success: true,
    event: ev || null,
    user: session && session.staff ? {
      nama: session.staff.full_name,
      role: session.staff.role,
      email: session.staff.email
    } : null
  };
}

// ---- UPDATE EVENT STATUS (Draf, Aktif, Selesai) ----

function handleUpdateEventStatus(data, session) {
  const eventId = data.event_id;
  const status = data.status || STATUS.ACTIVE;

  if (!eventId) return jsonError('event_id wajib diisi.', 400);

  const existing = findOne(SHEETS.EVENTS, 'event_id', eventId);
  if (!existing) return jsonError('Event tidak ditemukan.', 404);

  updateRow(SHEETS.EVENTS, 'event_id', eventId, { status });
  return { success: true, message: 'Status event berhasil diperbarui menjadi ' + status };
}

// ---- SAVE FORM CONFIG (Skema kuesioner kustom tiket) ----

function handleSaveFormConfig(data, session) {
  const customFields = data.custom_fields || [];
  try {
    PropertiesService.getScriptProperties().setProperty(
      'EVENT_CUSTOM_FIELDS',
      JSON.stringify(customFields)
    );
  } catch (e) {
    Logger.log('Save form config error: ' + e.message);
  }

  return {
    success: true,
    message: 'Skema formulir registrasi berhasil diperbarui.',
    count: customFields.length
  };
}

// ---- SUBSCRIBE NEWSLETTER ----

function handleSubscribeNewsletter(data) {
  const email = (data.email || '').trim().toLowerCase();
  if (!email) return jsonError('Email wajib diisi.', 400);

  // Cek sheet NEWSLETTER atau simpan ke ScriptProperties / log
  try {
    const props = PropertiesService.getScriptProperties();
    const existing = JSON.parse(props.getProperty('NEWSLETTER_EMAILS') || '[]');
    if (!existing.includes(email)) {
      existing.push(email);
      props.setProperty('NEWSLETTER_EMAILS', JSON.stringify(existing));
    }
  } catch (e) {}

  return {
    success: true,
    message: 'Terima kasih! Email Anda telah didaftarkan untuk notifikasi event ini.'
  };
}
