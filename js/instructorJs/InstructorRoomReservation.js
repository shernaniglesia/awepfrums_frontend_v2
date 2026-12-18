const state = {
    currentUserId: null,
    activeSemesterId: null,
    allMyReservations: [],
    filteredReservations: [],
    page: 1,
    limit: 10,
    total: 0,
    rooms: [],
    subjects: [],
    sections: [],
    filters: {
        search: '',
        status: '',
        date: '',
    },
};

let searchDebounceTimer = null;

function $(id) {
    return document.getElementById(id);
}

function toast(msg, error = false) {
    const n = document.createElement('div');
    n.className = 'toast' + (error ? ' error' : '');
    n.textContent = msg;
    $('toastRegion').append(n);
    setTimeout(() => n.remove(), 4000);
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatTime12(timeStr) {
    if (!timeStr) return '';
    const [hStr, mStr] = String(timeStr).split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
}

function renderStatusBadge(status) {
    const st = String(status || 'pending').toLowerCase();
    const map = {
        pending: 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;',
        approved: 'background:#dcfce7;color:#166534;border:1px solid #bbf7d0;',
        rejected: 'background:#fee2e2;color:#991b1b;border:1px solid #fecaca;',
        cancelled: 'background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;',
    };
    const style = map[st] || map.pending;
    return `<span class="chip" style="${style}font-weight:700;text-transform:uppercase;">${escapeHtml(st)}</span>`;
}

function updateStats(rows) {
    const list = Array.isArray(rows) ? rows : [];
    $('statTotal').textContent = list.length;
    $('statPending').textContent = list.filter((r) => r.status === 'pending').length;
    $('statApproved').textContent = list.filter((r) => r.status === 'approved').length;
    $('statRejected').textContent = list.filter((r) => r.status === 'rejected').length;
    $('statCancelled').textContent = list.filter((r) => r.status === 'cancelled').length;
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} reservation(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function applyFilters() {
    const q = state.filters.search.toLowerCase();
    const st = state.filters.status;
    const dt = state.filters.date;

    const matching = state.allMyReservations.filter((r) => {
        if (st && r.status !== st) return false;
        if (dt && ManilaTime.formatDate(r.reservation_date) !== dt) return false;
        if (q) {
            const haystack = `${r.room_name || ''} ${r.subject_code || ''} ${r.subject_description || ''} ${r.section_name || ''}`.toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    });

    state.total = matching.length;
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const startIdx = (state.page - 1) * state.limit;
    state.filteredReservations = matching.slice(startIdx, startIdx + state.limit);

    renderTable();
    renderPagination();
}

function renderTable() {
    const tbody = $('reservationsTbody');
    if (!state.filteredReservations.length) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:1.5rem;color:#64748b;">No room reservations found.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.filteredReservations
        .map((r) => {
            const isPending = r.status === 'pending';
            const cancelBtnHtml = isPending
                ? `<button type="button" class="mainContentButton danger" data-action="cancel" data-id="${r.id}">Cancel</button>`
                : '';

            return `
                        <tr data-id="${r.id}">
                            <td><strong>${escapeHtml(r.room_name || '-')}</strong></td>
                            <td>${escapeHtml(r.subject_code || '-')}</td>
                            <td>${escapeHtml(r.section_name || '-')}</td>
                            <td>${escapeHtml(r.reservation_date || '-')}</td>
                            <td>${escapeHtml(formatTime12(r.start_time))} – ${escapeHtml(formatTime12(r.end_time))}</td>
                            <td>${renderStatusBadge(r.status)}</td>
                            <td style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                                <button type="button" class="mainContentButton" data-action="view" data-id="${r.id}">Details</button>
                                ${cancelBtnHtml}
                            </td>
                        </tr>
                    `;
        })
        .join('');
}

function openDetailsModal(reservation) {
    const reviewedAtText = reservation.reviewed_at
        ? new Date(reservation.reviewed_at).toLocaleString('en-PH', { timeZone: ManilaTime.timeZone })
        : '—';
    const reviewerText = (reservation.reviewed_by_name || '').trim() || '—';
    const semesterText = reservation.semester_name
        ? `${reservation.semester_name} (${reservation.school_year || ''})`
        : '—';

    $('detailsBody').innerHTML = `
                <div class="detail-row"><span class="detail-label">Semester</span><span class="detail-val">${escapeHtml(semesterText)}</span></div>
                <div class="detail-row"><span class="detail-label">Room</span><span class="detail-val">${escapeHtml(reservation.room_name || '-')}</span></div>
                <div class="detail-row"><span class="detail-label">Subject</span><span class="detail-val">${escapeHtml(reservation.subject_code || '')} — ${escapeHtml(reservation.subject_description || '')}</span></div>
                <div class="detail-row"><span class="detail-label">Year &amp; Section</span><span class="detail-val">${escapeHtml(reservation.section_name || '-')}</span></div>
                <div class="detail-row"><span class="detail-label">Date</span><span class="detail-val">${escapeHtml(reservation.reservation_date || '-')}</span></div>
                <div class="detail-row"><span class="detail-label">Time Slot</span><span class="detail-val">${escapeHtml(formatTime12(reservation.start_time))} – ${escapeHtml(formatTime12(reservation.end_time))}</span></div>
                <div class="detail-row"><span class="detail-label">Status</span><span class="detail-val">${renderStatusBadge(reservation.status)}</span></div>
                <div class="detail-row"><span class="detail-label">Reviewed By</span><span class="detail-val">${escapeHtml(reviewerText)}</span></div>
                <div class="detail-row"><span class="detail-label">Reviewed At</span><span class="detail-val">${escapeHtml(reviewedAtText)}</span></div>
            `;
    $('detailsDialog').showModal();
}

async function loadFormOptions() {
    try {
        const [roomsRes, subjRes, secRes, semRes] = await Promise.all([
            api('/api/rooms'),
            api('/api/subjects?includeArchived=false'),
            api('/api/year-sections?includeArchived=false'),
            api('/api/semesters?includeArchived=false'),
        ]);

        state.rooms = (roomsRes.data || []).filter(
            (r) => !r.is_archived && r.status === 'available'
        );
        $('roomSelect').innerHTML =
            '<option value="">Select available room…</option>' +
            state.rooms.map((r) => `<option value="${r.id}">${escapeHtml(r.room_name)}</option>`).join('');

        state.subjects = subjRes.data || [];
        $('subjectSelect').innerHTML =
            '<option value="">Select subject…</option>' +
            state.subjects
                .map((s) => `<option value="${s.id}">${escapeHtml(s.subject_code)} — ${escapeHtml(s.subject_description || '')}</option>`)
                .join('');

        state.sections = secRes.data || [];
        $('sectionSelect').innerHTML =
            '<option value="">Select year &amp; section…</option>' +
            state.sections.map((ys) => `<option value="${ys.id}">${escapeHtml(ys.section_name)}</option>`).join('');

        const semesters = semRes.data || [];
        const activeSem = semesters.find((s) => Boolean(s.is_active) || Number(s.is_active) === 1);
        if (activeSem) {
            state.activeSemesterId = activeSem.id;
            $('semesterSubTitle').textContent = `Active Term: ${activeSem.semester_name}, SY: ${activeSem.school_year}`;
        }
    } catch (err) {
        toast(err.message || 'Failed to load form options.', true);
    }
}

async function loadMyReservations() {
    try {
        const res = await api('/api/room-reservations/my');
        const allRows = Array.isArray(res.data) ? res.data : Array.isArray(res) ? res : [];

        // Filter to the currently logged-in instructor's own reservations
        state.allMyReservations = state.currentUserId
            ? allRows.filter((r) => Number(r.instructor_id) === Number(state.currentUserId))
            : allRows;

        updateStats(state.allMyReservations);
        applyFilters();
    } catch (err) {
        toast(err.message || 'Failed to load room reservations.', true);
        $('reservationsTbody').innerHTML = `<tr><td colspan="7" style="text-align:center;padding:1.5rem;color:var(--danger);">Unable to load reservations.</td></tr>`;
    }
}

async function handleCreateReservation(e) {
    e.preventDefault();

    const roomId = Number($('roomSelect').value);
    const subjectId = Number($('subjectSelect').value);
    const sectionId = Number($('sectionSelect').value);
    const reservationDate = $('reservationDateInput').value;
    const startTime = $('startTimeInput').value;
    const endTime = $('endTimeInput').value;

    if (!roomId || !subjectId || !sectionId || !reservationDate || !startTime || !endTime) {
        toast('Please complete all required fields.', true);
        return;
    }

    if (startTime >= endTime) {
        toast('End time must be later than start time.', true);
        return;
    }

    const btn = $('submitReservationBtn');
    btn.disabled = true;

    try {
        await api('/api/room-reservations', {
            method: 'POST',
            body: JSON.stringify({
                ...(state.activeSemesterId && { semester_id: Number(state.activeSemesterId) }),
                room_id: roomId,
                subject_id: subjectId,
                section_id: sectionId,
                reservation_date: reservationDate,
                start_time: startTime,
                end_time: endTime,
            }),
        });
        toast('Room reservation submitted for approval.');
        $('createReservationDialog').close();
        $('createReservationForm').reset();
        await loadMyReservations();
    } catch (err) {
        toast(err.message || 'Failed to create room reservation.', true);
    } finally {
        btn.disabled = false;
    }
}

async function handleCancelReservation(id, btn) {
    const target = state.allMyReservations.find((r) => Number(r.id) === Number(id));
    if (!target || target.status !== 'pending') {
        toast('Only pending reservations can be cancelled.', true);
        return;
    }

    if (!confirm('Cancel this pending room reservation?')) return;

    btn.disabled = true;
    try {
        await api(`/api/room-reservations/${id}/cancel`, { method: 'PATCH' });
        toast('Room reservation cancelled.');
        await loadMyReservations();
    } catch (err) {
        toast(err.message || 'Failed to cancel reservation.', true);
        btn.disabled = false;
    }
}

initProtectedPage('instructor', async (user) => {
    state.currentUserId = user?.userId || user?.id || null;

    $('openCreateModalBtn').onclick = () => {
        $('createReservationForm').reset();
        $('createReservationDialog').showModal();
    };
    $('closeCreateDialogBtn').onclick = $('cancelCreateDialogBtn').onclick = () =>
        $('createReservationDialog').close();
    $('createReservationForm').onsubmit = handleCreateReservation;

    $('closeDetailsDialogBtn').onclick = $('closeDetailsFooterBtn').onclick = () =>
        $('detailsDialog').close();

    $('searchInput').oninput = (e) => {
        state.filters.search = e.target.value.trim();
        state.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => applyFilters(), 200);
    };
    $('statusFilter').onchange = (e) => {
        state.filters.status = e.target.value;
        state.page = 1;
        applyFilters();
    };
    $('dateFilter').onchange = (e) => {
        state.filters.date = e.target.value;
        state.page = 1;
        applyFilters();
    };
    $('resetFiltersBtn').onclick = () => {
        state.filters = { search: '', status: '', date: '' };
        state.page = 1;
        $('searchInput').value = '';
        $('statusFilter').value = '';
        $('dateFilter').value = '';
        applyFilters();
    };

    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            applyFilters();
        }
    };
    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            applyFilters();
        }
    };
    $('pageSize').onchange = (e) => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        applyFilters();
    };

    $('reservationsTbody').onclick = async (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const id = Number(btn.dataset.id);
        const action = btn.dataset.action;
        const item = state.allMyReservations.find((r) => Number(r.id) === id);
        if (!item) return;

        if (action === 'view') {
            openDetailsModal(item);
        } else if (action === 'cancel') {
            await handleCancelReservation(id, btn);
        }
    };

    window.addEventListener('notifications-updated', () => {
        loadMyReservations();
    });

    await Promise.all([loadFormOptions(), loadMyReservations()]);
});