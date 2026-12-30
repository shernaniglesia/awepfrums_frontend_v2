const state = {
    page: 1,
    limit: 20,
    search: '',
    role_used: '',
    module: '',
    startDate: '',
    endDate: '',
    total: 0,
    logs: []
};

let searchTimer = null;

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
    loadLogs();
});

function bindEvents() {
    $('refreshLogsBtn').onclick = () => loadLogs();

    $('searchInput').oninput = (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            state.search = e.target.value.trim();
            state.page = 1;
            loadLogs();
        }, 350);
    };

    $('roleFilter').onchange = (e) => {
        state.role_used = e.target.value;
        state.page = 1;
        loadLogs();
    };

    $('moduleFilter').onchange = (e) => {
        state.module = e.target.value;
        state.page = 1;
        loadLogs();
    };

    $('startDateInput').onchange = (e) => {
        state.startDate = e.target.value;
        state.page = 1;
        loadLogs();
    };

    $('endDateInput').onchange = (e) => {
        state.endDate = e.target.value;
        state.page = 1;
        loadLogs();
    };

    $('resetFiltersBtn').onclick = () => {
        state.search = '';
        state.role_used = '';
        state.module = '';
        state.startDate = '';
        state.endDate = '';
        state.page = 1;

        $('searchInput').value = '';
        $('roleFilter').value = '';
        $('moduleFilter').value = '';
        $('startDateInput').value = '';
        $('endDateInput').value = '';

        loadLogs();
    };

    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page -= 1;
            loadLogs();
        }
    };

    $('nextPageBtn').onclick = () => {
        if (state.page * state.limit < state.total) {
            state.page += 1;
            loadLogs();
        }
    };

    $('pageSize').onchange = (e) => {
        state.limit = Number(e.target.value) || 20;
        state.page = 1;
        loadLogs();
    };

    // $('logsTableBody').onclick = (e) => {
    //     const btn = e.target.closest('button[data-action="inspect"]');
    //     if (!btn) return;
    //     const entry = state.logs.find((item) => String(item.id) === btn.dataset.id);
    //     if (!entry) return;

    //     const payload = entry.parsed_details !== undefined ? entry.parsed_details : entry.details;
    //     $('detailsPre').textContent =
    //         typeof payload === 'object' && payload !== null
    //             ? JSON.stringify(payload, null, 2)
    //             : String(payload ?? 'No additional details recorded.');
    //     $('detailsDialog').showModal();
    // };

    $('closeDetailsBtn').onclick = $('closeDetailsFooterBtn').onclick = () => {
        $('detailsDialog').close();
    };
}

function populateModuleDropdown(modules = []) {
    const select = $('moduleFilter');
    const current = state.module;
    const options = ['<option value="">All modules</option>'].concat(
        modules.map((mod) => `<option value="${mod}">${mod}</option>`)
    );
    select.innerHTML = options.join('');
    if (current && modules.includes(current)) {
        select.value = current;
    }
}

async function loadLogs() {
    try {
        const params = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            ...(state.search && { search: state.search }),
            ...(state.role_used && { role_used: state.role_used }),
            ...(state.module && { module: state.module }),
            ...(state.startDate && { startDate: state.startDate }),
            ...(state.endDate && { endDate: state.endDate }),
        });

        const res = await api(`/api/activity-logs?${params.toString()}`);
        state.logs = res.data || [];
        state.total = res.total || 0;

        populateModuleDropdown(res.modules || []);
        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load activity logs', true);
        $('logsTableBody').innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--danger);">Error loading activity logs.</td></tr>`;
    }
}

function formatTimestamp(ts) {
    if (!ts) return '-';
    return new Date(ts).toLocaleString('en-PH', {
        timeZone: 'Asia/Manila',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}

function renderTable() {
    const tbody = $('logsTableBody');
    if (state.logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted);">No activity logs match your filters.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.logs
        .map((log) => {
            const actorLabel = log.actor_name
                ? `<strong>${log.actor_name}</strong><br><span style="color:#64748b;font-size:0.68rem;">${log.email || ''}</span>`
                : `<span style="color:#64748b;">System / Guest</span>`;

            const roleBadgeClass =
                log.role_used === 'admin'
                    ? 'active'
                    : log.role_used === 'system'
                        ? 'inactive'
                        : 'restricted';

            const summaryText =
                log.parsed_details && typeof log.parsed_details === 'object'
                    ? JSON.stringify(log.parsed_details)
                    : log.details || '-';

            const hasDetails = Boolean(log.details);

            // return `
            //     <tr>
            //         <td>${formatTimestamp(log.created_at)}</td>
            //         <td>${actorLabel}</td>
            //         <td><span class="status ${roleBadgeClass}">${String(log.role_used).toUpperCase()}</span></td>
            //         <td><span class="chip">${log.module}</span></td>
            //         <td><strong>${log.action}</strong></td>
            //         <td>${log.target_id ?? '-'}</td>
            //         <td>${log.ip_address || '-'}</td>
            //         <td>
            //             ${hasDetails
            //                 ? `<button class="mainContentButton" data-action="inspect" data-id="${log.id}" title="${String(summaryText).replace(/"/g, '&quot;')}">View JSON</button>`
            //                 : `<span style="color:#94a3b8;">—</span>`
            //             }
            //         </td>
            //     </tr>
            // `;
            return `
                        <tr>
                            <td>${formatTimestamp(log.created_at)}</td>
                            <td>${actorLabel}</td>
                            <td><span class="status ${roleBadgeClass}">${String(log.role_used).toUpperCase()}</span></td>
                            <td><span class="chip">${log.module}</span></td>
                            <td><strong>${log.action}</strong></td>
                            <td>
                                ${hasDetails
                                    ? `<strong>${log.details}</strong>`
                                    : `<span style="color:#94a3b8;">—</span>`
                                }
                            </td>
                        </tr>
                    `;
        })
        .join('');
}

function renderPagination() {
    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);
    $('paginationInfo').textContent =
        state.total > 0 ? `Showing ${start}-${end} of ${state.total} log entries` : 'No log entries';
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page * state.limit >= state.total;
}