const state = {
    reservations: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    status: '',
    date: ''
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

initProtectedPage('admin', () => {
    bindEvents();
    loadReservations();
});

function bindEvents() {
    $('refreshBtn').onclick = () => loadReservations();

    $('searchInput').oninput = (e) => {
        state.search = e.target.value.trim();
        state.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => loadReservations(), 200);
    };

    $('statusFilter').onchange = (e) => {
        state.status = e.target.value;
        state.page = 1;
        loadReservations();
    };

    $('dateFilter').onchange = (e) => {
        state.date = e.target.value;
        state.page = 1;
        loadReservations();
    };

    $('resetFiltersBtn').onclick = () => {
        state.search = '';
        state.status = '';
        state.date = '';
        state.page = 1;
        $('searchInput').value = '';
        $('statusFilter').value = '';
        $('dateFilter').value = '';
        loadReservations();
    };

    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            loadReservations();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            loadReservations();
        }
    };

    $('pageSize').onchange = (e) => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadReservations();
    };

    $('closeReviewBtn').onclick = $('cancelReviewBtn').onclick = () => $('reviewDialog').close();
    $('reviewForm').onsubmit = handleReviewReservation;

    $('reservationsTableBody').onclick = (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const item = state.reservations.find((r) => String(r.id) === btn.dataset.id);
        if (!item) return;
        openReviewDialog(item, btn.dataset.action);
    };
}

async function loadReservations() {
    try {
        const params = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            ...(state.search && { search: state.search }),
            ...(state.status && { status: state.status }),
            ...(state.date && { date: state.date }),
        });
        const res = await api(`/api/room-reservations?${params.toString()}`);
        state.reservations = res.data || [];
        state.total = res.total ?? state.reservations.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load room reservations', true);
        $('reservationsTableBody').innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--danger);">Error loading reservations.</td></tr>`;
    }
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

function formatTime(t) {
    if (!t) return '-';
    const [hStr, mStr] = String(t).split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
}

function renderTable() {
    const tbody = $('reservationsTableBody');

    if (state.reservations.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted);">No room reservations match your filters.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.reservations
        .map((r) => {
            const badgeClass =
                r.status === 'approved'
                    ? 'active'
                    : r.status === 'pending'
                        ? 'restricted'
                        : 'archived';

            const actions =
                r.status === 'pending'
                    ? `
                        <button class="mainContentButton primary" data-action="approved" data-id="${r.id}">Approve</button>
                        <button class="mainContentButton danger" data-action="rejected" data-id="${r.id}">Reject</button>
                      `
                    : `<span style="color:#94a3b8;font-size:0.72rem;">${r.reviewed_by_name ? `Reviewed by ${r.reviewed_by_name}` : 'No actions'
                    }</span>`;

            return `
                <tr>
                    <td><strong>${r.room_name}</strong></td>
                    <td>${r.instructor_name || '-'}<br><span style="color:#64748b;font-size:0.68rem;">${r.instructor_email || ''}</span></td>
                    <td><strong>${r.subject_code}</strong><br><span class="chip">${r.section_name}</span></td>
                    <td>${r.reservation_date}</td>
                    <td>${formatTime(r.start_time)} – ${formatTime(r.end_time)}</td>
                    <td><span class="status ${badgeClass}">${String(r.status).toUpperCase()}</span></td>
                    <td><div class="actions">${actions}</div></td>
                </tr>
            `;
        })
        .join('');
}

function openReviewDialog(item, nextStatus) {
    $('reviewId').value = item.id;
    $('reviewStatus').value = nextStatus;
    $('reviewTitle').textContent = `${nextStatus === 'approved' ? 'Approve' : 'Reject'} Room Reservation`;
    $('reviewSummary').textContent = `${nextStatus === 'approved' ? 'Approve' : 'Reject'} ${item.instructor_name}'s request for ${item.room_name} (${item.subject_code} — ${item.section_name}) on ${item.reservation_date} (${formatTime(item.start_time)} – ${formatTime(item.end_time)})?`;
    $('confirmReviewBtn').textContent = nextStatus === 'approved' ? 'Approve' : 'Reject';
    $('confirmReviewBtn').className =
        nextStatus === 'rejected' ? 'danger mainContentButton' : 'primary mainContentButton';
    $('reviewDialog').showModal();
}

async function handleReviewReservation(e) {
    e.preventDefault();
    const id = $('reviewId').value;
    const status = $('reviewStatus').value;
    const btn = $('confirmReviewBtn');

    btn.disabled = true;
    try {
        await api(`/api/room-reservations/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        });
        toast(`Room reservation ${status}`);
        $('reviewDialog').close();
        loadReservations();
    } catch (err) {
        toast(err.message || 'Failed to update reservation status', true);
    } finally {
        btn.disabled = false;
    }
}