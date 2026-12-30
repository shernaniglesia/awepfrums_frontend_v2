const state = {
    currentUserId: null,
    sent: [],
    incoming: [],
    history: [],
    subjects: [],
    sections: [],
    activeTab: 'incoming',
    activeTypeFilter: 'all',
    search: '',
    page: 1,
    limit: 10,
    total: 0,
    pendingGiveRequest: null,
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

function formatShortTime(timeStr) {
    if (!timeStr) return '';
    const [hStr, mStr] = String(timeStr).split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
}

initProtectedPage('instructor', async (session) => {
    state.currentUserId = Number(
        session.user?.id || session.user?.userId || session.userId || session.id
    );
    bindEvents();
    await Promise.all([loadCatalogOptions(), loadRequests()]);
});

function bindEvents() {
    $('refreshBtn').onclick = () => loadRequests();

    const searchInput = $('searchInput');
    if (searchInput) {
        searchInput.oninput = (e) => {
            state.search = e.target.value.trim();
            state.page = 1;
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => renderRequests(), 200);
        };
    }

    document.querySelectorAll('.req-tab-btn').forEach((btn) => {
        btn.onclick = () => {
            document.querySelectorAll('.req-tab-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            state.activeTab = btn.dataset.reqTab;
            state.page = 1;
            renderRequests();
        };
    });

    document.querySelectorAll('.req-filter-btn').forEach((btn) => {
        btn.onclick = () => {
            document.querySelectorAll('.req-filter-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            state.activeTypeFilter = btn.dataset.reqType;
            state.page = 1;
            renderRequests();
        };
    });

    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            renderRequests();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            renderRequests();
        }
    };

    $('pageSize').onchange = (e) => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        renderRequests();
    };

    $('closeApproveGiveBtn').onclick = $('cancelApproveGiveBtn').onclick = () =>
        $('approveGiveDialog').close();
    $('approveGiveForm').onsubmit = handleApproveGiveSubmit;

    window.addEventListener('notifications-updated', (event) => {
        const latest = event?.detail?.notifications?.[0];
        const notifType = String(latest?.type || '');
        if (!notifType || notifType.startsWith('schedule_')) {
            clearTimeout(reloadTimer);
            reloadTimer = setTimeout(() => loadRequests(), 150);
        }
    });
}

async function loadCatalogOptions() {
    try {
        const [subjRes, secRes] = await Promise.all([
            api('/api/subjects?includeArchived=false'),
            api('/api/year-sections?includeArchived=false'),
        ]);

        state.subjects = subjRes.data || [];
        $('approveGiveSubjectSelect').innerHTML =
            '<option value="">Select subject…</option>' +
            state.subjects
                .map((s) => `<option value="${s.id}">${escapeHtml(s.subject_code)}</option>`)
                .join('');

        state.sections = secRes.data || [];
        $('approveGiveSectionSelect').innerHTML =
            '<option value="">Select year &amp; section…</option>' +
            state.sections
                .map((ys) => `<option value="${ys.id}">${escapeHtml(ys.section_name)}</option>`)
                .join('');
    } catch (_) {
        // Non-blocking fallback if catalog fails to load
    }
}

async function loadRequests() {
    try {
        const res = await api('/api/schedule-change-requests/my');
        const payload = res.data || res || {};
        state.sent = Array.isArray(payload.sent) ? payload.sent : [];
        state.incoming = Array.isArray(payload.incoming) ? payload.incoming : [];
        state.history = Array.isArray(payload.history) ? payload.history : [];

        $('incomingCount').textContent = state.incoming.length;
        $('sentCount').textContent = state.sent.length;
        $('historyCount').textContent = state.history.length;
        renderRequests();
    } catch (err) {
        toast(err.message || 'Failed to load schedule change requests.', true);
    }
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} request(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function renderRequests() {
    const container = $('requestsContainer');
    const baseList =
        state.activeTab === 'incoming'
            ? state.incoming
            : state.activeTab === 'sent'
                ? state.sent
                : state.history;

    const q = state.search.toLowerCase();
    const filtered = baseList.filter((r) => {
        if (state.activeTypeFilter !== 'all' && String(r.request_type).toLowerCase() !== state.activeTypeFilter) {
            return false;
        }
        if (!q) return true;
        const haystack = [
            r.request_type,
            r.status,
            r.source_instructor_name,
            r.target_instructor_name,
            r.source_room_name,
            r.target_room_name,
            r.source_subject_code,
            r.target_subject_code,
            r.source_section_name,
            r.target_section_name,
            r.source_date,
            r.target_date,
        ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        return haystack.includes(q);
    });

    state.total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const startIdx = (state.page - 1) * state.limit;
    const pageItems = filtered.slice(startIdx, startIdx + state.limit);

    renderPagination();

    if (!pageItems.length) {
        container.innerHTML = `<p style="color:#64748b;font-size:0.78rem;">No matching ${state.activeTab} schedule change requests.</p>`;
        return;
    }

    container.innerHTML = pageItems
        .map((req) => {
            const st = String(req.status || 'pending').toLowerCase();
            const reqType = String(req.request_type || 'request').toLowerCase();
            const isInitiator = Number(req.source_instructor_id) === Number(state.currentUserId);

            let peerLabel = '';
            if (state.activeTab === 'incoming') {
                peerLabel = `From: ${req.source_instructor_name || `#${req.source_instructor_id}`}`;
            } else if (state.activeTab === 'sent') {
                peerLabel = `To: ${req.target_instructor_name || `#${req.target_instructor_id || '—'}`}`;
            } else {
                const fromName = req.source_instructor_name || `#${req.source_instructor_id}`;
                const toName = req.target_instructor_name || `#${req.target_instructor_id || '—'}`;
                peerLabel = isInitiator
                    ? `Sent by You → To: ${toName}`
                    : `From: ${fromName} → To: You (${toName})`;
            }

            const slotSummary = [
                req.source_date || '',
                req.source_start_time
                    ? `${formatShortTime(req.source_start_time)} – ${formatShortTime(req.source_end_time)}`
                    : '',
                req.source_room_name ? `Room ${req.source_room_name}` : '',
                req.source_subject_code || '',
                req.source_section_name || '',
            ]
                .filter(Boolean)
                .join(' • ');

            const swapHtml =
                reqType === 'swap' && (req.target_date || req.target_room_name)
                    ? `<div class="req-swap-target"><strong>Swap Target:</strong> ${escapeHtml(
                        [
                            req.target_date || '',
                            req.target_start_time
                                ? `${formatShortTime(req.target_start_time)} – ${formatShortTime(req.target_end_time)}`
                                : '',
                            req.target_room_name ? `Room ${req.target_room_name}` : '',
                            req.target_subject_code || '',
                            req.target_section_name || '',
                        ]
                            .filter(Boolean)
                            .join(' • ')
                    )}</div>`
                    : '';

            let auditHtml = '';
            if (state.activeTab === 'history') {
                const auditParts = [];
                if (req.created_at_manila) auditParts.push(`Created: ${req.created_at_manila}`);
                if (req.reviewed_at_manila) {
                    const reviewer = req.reviewed_by_name ? ` by ${req.reviewed_by_name}` : '';
                    auditParts.push(`Updated${reviewer}: ${req.reviewed_at_manila}`);
                }
                if (auditParts.length) {
                    auditHtml = `<div class="req-audit-line">${escapeHtml(auditParts.join(' • '))}</div>`;
                }
            }

            let actionsHtml = '';
            if (st === 'pending' && state.activeTab === 'incoming') {
                actionsHtml = `
                            <button type="button" class="mainContentButton primary" data-approve-id="${req.id}" data-req-type="${escapeHtml(reqType)}">Approve</button>
                            <button type="button" class="mainContentButton danger" data-reject-id="${req.id}">Decline</button>
                        `;
            } else if (st === 'pending' && state.activeTab === 'sent') {
                actionsHtml = `
                            <button type="button" class="mainContentButton danger" data-cancel-id="${req.id}">Cancel</button>
                        `;
            }

            return `
                        <div class="req-card">
                            <div>
                                <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                                    <strong>[${escapeHtml(reqType.toUpperCase())}]</strong>
                                    <span class="status-pill status-${escapeHtml(st)}">${escapeHtml(st)}</span>
                                </div>
                                <div class="req-meta">${escapeHtml(peerLabel)}</div>
                                <div class="req-detail-line">${escapeHtml(slotSummary)}</div>
                                ${swapHtml}
                                ${auditHtml}
                            </div>
                            <div class="req-actions">${actionsHtml}</div>
                        </div>
                    `;
        })
        .join('');

    container.querySelectorAll('button[data-cancel-id]').forEach((btn) => {
        btn.onclick = async () => {
            try {
                await api(`/api/schedule-change-requests/${Number(btn.dataset.cancelId)}/cancel`, {
                    method: 'PATCH',
                });
                toast('Schedule change request cancelled.');
                await loadRequests();
            } catch (err) {
                toast(err.message || 'Failed to cancel request.', true);
            }
        };
    });

    container.querySelectorAll('button[data-reject-id]').forEach((btn) => {
        btn.onclick = async () => {
            try {
                await api(`/api/schedule-change-requests/${Number(btn.dataset.rejectId)}/review`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'rejected' }),
                });
                toast('Schedule change request declined.');
                await loadRequests();
            } catch (err) {
                toast(err.message || 'Failed to decline request.', true);
            }
        };
    });

    container.querySelectorAll('button[data-approve-id]').forEach((btn) => {
        btn.onclick = async () => {
            const id = Number(btn.dataset.approveId);
            const reqType = btn.dataset.reqType;
            if (reqType === 'give') {
                const reqObj = state.incoming.find((r) => Number(r.id) === id);
                state.pendingGiveRequest = reqObj || null;
                $('approveGiveSummary').innerHTML = `
                            <div><strong>From:</strong> ${escapeHtml(reqObj?.source_instructor_name || '')}</div>
                            <div><strong>Slot:</strong> ${escapeHtml(reqObj?.source_date || '')} (${escapeHtml(formatShortTime(reqObj?.source_start_time))} – ${escapeHtml(formatShortTime(reqObj?.source_end_time))}) • Room ${escapeHtml(reqObj?.source_room_name || '')}</div>
                        `;
                $('approveGiveDialog').showModal();
                return;
            }

            try {
                await api(`/api/schedule-change-requests/${id}/review`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'approved' }),
                });
                toast('Schedule change request approved.');
                await loadRequests();
            } catch (err) {
                toast(err.message || 'Failed to approve request.', true);
            }
        };
    });
}

async function handleApproveGiveSubmit(e) {
    e.preventDefault();
    const reqObj = state.pendingGiveRequest;
    if (!reqObj) return;

    const subjectId = Number($('approveGiveSubjectSelect').value);
    const sectionId = Number($('approveGiveSectionSelect').value);
    if (!subjectId || !sectionId) {
        toast('Please choose both a subject and a year & section.', true);
        return;
    }

    const btn = $('submitApproveGiveBtn');
    btn.disabled = true;
    try {
        await api(`/api/schedule-change-requests/${Number(reqObj.id)}/review`, {
            method: 'PATCH',
            body: JSON.stringify({
                status: 'approved',
                target_subject_id: subjectId,
                target_section_id: sectionId,
            }),
        });
        toast('Given schedule approved and assigned.');
        $('approveGiveDialog').close();
        await loadRequests();
    } catch (err) {
        toast(err.message || 'Failed to approve given schedule.', true);
    } finally {
        btn.disabled = false;
    }
}