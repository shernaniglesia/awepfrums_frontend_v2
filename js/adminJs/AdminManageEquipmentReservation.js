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

    $('closeStatusBtn').onclick = $('cancelStatusBtn').onclick = () => $('statusDialog').close();
    $('statusForm').onsubmit = handleConfirmStatus;

    $('reservationsTableBody').onclick = (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const item = state.reservations.find((r) => String(r.id) === btn.dataset.id);
        if (!item) return;

        const nextStatus = btn.dataset.action; // 'checked_out' | 'returned'
        $('targetReservationId').value = item.id;
        $('targetNextStatus').value = nextStatus;
        $('statusDialogTitle').textContent =
            nextStatus === 'checked_out' ? 'Mark as Checked Out' : 'Mark as Returned';
        $('statusDialogSummary').textContent = `${nextStatus === 'checked_out' ? 'Check out' : 'Mark as returned'
            } "${item.equipment_name}" for ${item.borrower_name} on ${item.reservation_date} (${formatTime(item.start_time)} – ${formatTime(item.end_time)})?`;
        $('confirmStatusBtn').textContent =
            nextStatus === 'checked_out' ? 'Check Out' : 'Mark Returned';
        $('statusDialog').showModal();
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
        const res = await api(`/api/equipment-reservations?${params.toString()}`);
        state.reservations = res.data || [];
        state.total = res.total ?? state.reservations.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load equipment reservations', true);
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

function formatStatusLabel(st) {
    if (st === 'checked_out') return 'CHECKED OUT';
    return String(st || '').toUpperCase();
}

function renderTable() {
    const tbody = $('reservationsTableBody');

    if (state.reservations.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted);">No equipment reservations match your filters.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.reservations
        .map((r) => {
            const badgeClass =
                r.status === 'returned'
                    ? 'active'
                    : r.status === 'reserved' || r.status === 'checked_out'
                        ? 'restricted'
                        : 'archived';

            let actionHtml = '<span style="color:#94a3b8;">—</span>';
            if (r.status === 'reserved') {
                actionHtml = `<button class="mainContentButton primary" data-action="checked_out" data-id="${r.id}">Check Out</button>`;
            } else if (r.status === 'checked_out') {
                actionHtml = `<button class="mainContentButton primary" data-action="returned" data-id="${r.id}">Return</button>`;
            }

            return `
                <tr>
                    <td><strong>${r.equipment_name}</strong><br><span class="chip">${r.equipment_category || ''}</span></td>
                    <td>${r.borrower_name || '-'}<br><span style="color:#64748b;font-size:0.68rem;">${r.borrower_email || ''}</span></td>
                    <td>${r.reservation_date}</td>
                    <td>${formatTime(r.start_time)} – ${formatTime(r.end_time)}</td>
                    <td>${r.purpose || '—'}</td>
                    <td><span class="status ${badgeClass}">${formatStatusLabel(r.status)}</span></td>
                    <td><div class="actions">${actionHtml}</div></td>
                </tr>
            `;
        })
        .join('');
}

async function handleConfirmStatus(e) {
    e.preventDefault();
    const id = $('targetReservationId').value;
    const status = $('targetNextStatus').value;
    const btn = $('confirmStatusBtn');

    btn.disabled = true;
    try {
        await api(`/api/equipment-reservations/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        });
        toast(`Reservation marked as ${formatStatusLabel(status)}`);
        $('statusDialog').close();
        loadReservations();
    } catch (err) {
        toast(err.message || 'Failed to update status', true);
    } finally {
        btn.disabled = false;
    }
}