const state = {
    rows: [],
    filtered: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    status: '',
};

let reloadTimer = null;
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

function renderStatusChip(status) {
    const st = String(status || 'reserved').toLowerCase();
    const map = {
        reserved: 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;',
        checked_out: 'background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe;',
        returned: 'background:#dcfce7;color:#166534;border:1px solid #bbf7d0;',
        cancelled: 'background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;',
    };
    return `<span class="chip" style="${map[st] || map.reserved}font-weight:700;text-transform:uppercase;">${escapeHtml(st.replace('_', ' '))}</span>`;
}

function updateStats(list) {
    $('statTotal').textContent = list.length;
    $('statReserved').textContent = list.filter((r) => r.status === 'reserved').length;
    $('statCheckedOut').textContent = list.filter((r) => r.status === 'checked_out').length;
    $('statReturned').textContent = list.filter((r) => r.status === 'returned').length;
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
    const q = state.search.toLowerCase();
    const st = state.status;

    const matching = state.rows.filter((r) => {
        if (st && r.status !== st) return false;
        if (q) {
            const hay = `${r.equipment_name || ''} ${r.equipment_category || ''} ${r.purpose || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    state.total = matching.length;
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const startIdx = (state.page - 1) * state.limit;
    state.filtered = matching.slice(startIdx, startIdx + state.limit);

    renderTable();
    renderPagination();
}

function renderTable() {
    const tbody = $('myEquipTbody');
    if (!state.filtered.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:1.5rem;color:#64748b;">No equipment reservations found.</td></tr>`;
        return;
    }

    const todayStr = ManilaTime.getTodayStr();

    tbody.innerHTML = state.filtered
        .map((r) => {
            const canCancel = r.status === 'reserved';
            const isToday = r.reservation_date === todayStr;
            const actionHtml = canCancel
                ? `<button type="button" class="mainContentButton danger" data-cancel-id="${r.id}">Cancel</button>`
                : `<span style="font-size:0.74rem;color:#94a3b8;">No action</span>`;

            return `
                        <tr>
                            <td>
                                <strong>${escapeHtml(r.equipment_name || '-')}</strong>
                                ${r.equipment_category ? `<br><span style="color:#64748b;font-size:0.7rem;">${escapeHtml(r.equipment_category)}</span>` : ''}
                            </td>
                            <td>
                                ${escapeHtml(r.reservation_date || '-')}
                                ${isToday ? '<span class="chip" style="margin-left:0.35rem;background:#dcfce7;color:#14532d;font-weight:700;">TODAY</span>' : ''}
                            </td>
                            <td>${escapeHtml(formatTime12(r.start_time))} – ${escapeHtml(formatTime12(r.end_time))}</td>
                            <td>${escapeHtml(r.purpose || '—')}</td>
                            <td>${renderStatusChip(r.status)}</td>
                            <td>${actionHtml}</td>
                        </tr>
                    `;
        })
        .join('');
}

async function handleCancel(id, btn) {
    const target = state.rows.find((r) => Number(r.id) === Number(id));
    if (!target || target.status !== 'reserved') {
        toast('Only reserved items can be cancelled.', true);
        return;
    }

    if (!confirm('Cancel this equipment reservation?')) return;

    btn.disabled = true;
    try {
        await api(`/api/equipment-reservations/${id}/cancel`, { method: 'PATCH' });
        toast('Equipment reservation cancelled.');
        await loadMyReservations();
    } catch (err) {
        toast(err.message || 'Failed to cancel reservation.', true);
        btn.disabled = false;
    }
}

async function loadMyReservations() {
    try {
        const res = await api('/api/equipment-reservations/my');
        const list = Array.isArray(res.data) ? res.data : Array.isArray(res) ? res : [];
        state.rows = list;
        updateStats(state.rows);
        applyFilters();
    } catch (err) {
        toast(err.message || 'Failed to load equipment reservations.', true);
        $('myEquipTbody').innerHTML = `<tr><td colspan="6" style="text-align:center;padding:1.5rem;color:var(--danger);">Unable to load equipment reservations.</td></tr>`;
    }
}

initProtectedPage('instructor', async () => {
    $('refreshBtn').onclick = () => loadMyReservations();

    $('searchInput').oninput = (e) => {
        state.search = e.target.value.trim();
        state.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => applyFilters(), 200);
    };

    $('statusFilter').onchange = (e) => {
        state.status = e.target.value;
        state.page = 1;
        applyFilters();
    };

    $('resetBtn').onclick = () => {
        state.search = '';
        state.status = '';
        state.page = 1;
        $('searchInput').value = '';
        $('statusFilter').value = '';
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

    $('myEquipTbody').onclick = async (e) => {
        const btn = e.target.closest('button[data-cancel-id]');
        if (!btn) return;
        await handleCancel(Number(btn.dataset.cancelId), btn);
    };

    window.addEventListener('notifications-updated', (event) => {
        const latest = event?.detail?.notifications?.[0];
        const notifType = String(latest?.type || '');
        if (!notifType || notifType.startsWith('equipment_')) {
            clearTimeout(reloadTimer);
            reloadTimer = setTimeout(() => loadMyReservations(), 150);
        }
    });

    await loadMyReservations();
});