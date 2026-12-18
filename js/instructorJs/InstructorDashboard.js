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

function formatTime(t) {
    if (!t) return '-';
    const [hStr, mStr] = String(t).split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
}

function statusBadge(status) {
    const label = String(status || '').replace('_', ' ').toUpperCase();
    const cls =
        status === 'approved' || status === 'returned'
            ? 'active'
            : status === 'pending' || status === 'reserved' || status === 'checked_out'
                ? 'restricted'
                : 'archived';
    return `<span class="status ${cls}">${label}</span>`;
}

initProtectedPage('instructor', () => {
    $('refreshBtn').onclick = () => {
        loadInstructorDashboard();
        loadScheduleChangeRequestKpi();
    };

    $('myRoomResBody').onclick = async (e) => {
        const btn = e.target.closest('button[data-cancel-room]');
        if (!btn) return;
        btn.disabled = true;
        try {
            await api(`/api/room-reservations/${btn.dataset.cancelRoom}/cancel`, {
                method: 'PATCH',
            });
            toast('Room reservation cancelled');
            await loadInstructorDashboard();
        } catch (err) {
            toast(err.message || 'Failed to cancel room reservation', true);
            btn.disabled = false;
        }
    };

    $('myEquipResBody').onclick = async (e) => {
        const btn = e.target.closest('button[data-cancel-equip]');
        if (!btn) return;
        btn.disabled = true;
        try {
            await api(`/api/equipment-reservations/${btn.dataset.cancelEquip}/cancel`, {
                method: 'PATCH',
            });
            toast('Equipment reservation cancelled');
            await loadInstructorDashboard();
        } catch (err) {
            toast(err.message || 'Failed to cancel equipment reservation', true);
            btn.disabled = false;
        }
    };

    window.addEventListener('notifications-updated', (event) => {
        const latest = event?.detail?.notifications?.[0];
        const notifType = String(latest?.type || '');
        if (!notifType || notifType.startsWith('schedule_')) {
            loadScheduleChangeRequestKpi();
        }
    });

    loadInstructorDashboard();
    loadScheduleChangeRequestKpi();
});

async function loadScheduleChangeRequestKpi() {
    const card = $('kpiScheduleRequestsCard');
    const valEl = $('kpiIncomingSchedReq');
    const subEl = $('kpiSchedReqSub');
    if (!card || !valEl || !subEl) return;

    try {
        const res = await api('/api/schedule-change-requests/my');
        const payload = res?.data || res || {};
        const incoming = Array.isArray(payload.incoming) ? payload.incoming : [];
        const sent = Array.isArray(payload.sent) ? payload.sent : [];

        const inCount = incoming.filter(
            (r) => String(r?.status || 'pending').toLowerCase() === 'pending'
        ).length;
        const sentCount = sent.filter(
            (r) => String(r?.status || 'pending').toLowerCase() === 'pending'
        ).length;

        valEl.textContent = String(inCount);
        subEl.textContent =
            inCount > 0
                ? `Incoming to review • ${sentCount} sent`
                : `No incoming • ${sentCount} sent`;
        subEl.classList.toggle('kpi-sub-alert', inCount > 0);
        card.classList.toggle('has-pending-requests', inCount > 0);
    } catch (_) {
        valEl.textContent = '0';
        subEl.textContent = 'Get, Give & Swap';
        subEl.classList.remove('kpi-sub-alert');
        card.classList.remove('has-pending-requests');
    }
}

async function loadInstructorDashboard() {
    try {
        const res = await api('/api/dashboard/instructor');
        const data = res.data;

        if (data.activeSemester) {
            const sem = data.activeSemester;
            $('semesterBanner').textContent = `Active Term: ${sem.semester_name} (${sem.school_year}) • Today: ${data.today}`;
        } else {
            $('semesterBanner').textContent = `No active semester • Today: ${data.today}`;
        }

        $('kpiTodaysClasses').textContent = data.counts.todaysClasses;
        $('kpiTodayDate').textContent = data.today;
        $('kpiPendingRoom').textContent = data.counts.pendingRoomReservations;
        $('kpiApprovedRoomSub').textContent = `${data.counts.approvedRoomReservations} approved`;
        $('kpiActiveEquip').textContent = data.counts.activeEquipmentReservations;

        renderTodaysClasses(data.todaysClasses || []);
        renderUpcomingClasses(data.upcomingClasses || []);
        renderRoomReservations(data.roomReservations || []);
        renderEquipmentReservations(data.equipmentReservations || []);
    } catch (err) {
        toast(err.message || 'Failed to load instructor dashboard', true);
    }
}

function renderTodaysClasses(items) {
    const tbody = $('todaysClassesBody');
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No classes scheduled for you today.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map((c) => {
            const mode = c.delivery_mode === 'asynchronous' ? 'ASYNC' : 'SYNC';
            return `
                <tr>
                    <td>${formatTime(c.start_time)} – ${formatTime(c.end_time)}</td>
                    <td><strong>${c.room_name}</strong></td>
                    <td><strong>${c.subject_code}</strong> <span class="chip">${c.section_name}</span></td>
                    <td><span class="status ${c.delivery_mode === 'asynchronous' ? 'inactive' : 'active'}">${mode}</span></td>
                </tr>
            `;
        })
        .join('');
}

function renderUpcomingClasses(items) {
    const tbody = $('upcomingClassesBody');
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No upcoming classes found.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map(
            (c) => `
            <tr>
                <td><strong>${c.schedule_date}</strong><br><span style="color:#64748b;font-size:0.68rem;">${c.day_of_week}</span></td>
                <td>${formatTime(c.start_time)} – ${formatTime(c.end_time)}</td>
                <td><strong>${c.room_name}</strong></td>
                <td><strong>${c.subject_code}</strong> <span class="chip">${c.section_name}</span></td>
            </tr>
        `
        )
        .join('');
}

function renderRoomReservations(items) {
    const tbody = $('myRoomResBody');
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No room reservations yet.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map((r) => {
            const canCancel = r.status === 'pending';
            const action = canCancel
                ? `<button class="mainContentButton danger" data-cancel-room="${r.id}">Cancel</button>`
                : `<span style="color:#94a3b8;">—</span>`;
            return `
                <tr>
                    <td><strong>${r.room_name}</strong><br><span style="color:#64748b;font-size:0.68rem;">${r.subject_code} (${r.section_name})</span></td>
                    <td>${r.reservation_date}<br><span style="color:#64748b;font-size:0.68rem;">${formatTime(r.start_time)} – ${formatTime(r.end_time)}</span></td>
                    <td>${statusBadge(r.status)}</td>
                    <td>${action}</td>
                </tr>
            `;
        })
        .join('');
}

function renderEquipmentReservations(items) {
    const tbody = $('myEquipResBody');
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No equipment reservations yet.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map((e) => {
            const action =
                e.status === 'reserved'
                    ? `<button class="mainContentButton danger" data-cancel-equip="${e.id}">Cancel</button>`
                    : `<span style="color:#94a3b8;">—</span>`;
            return `
                <tr>
                    <td><strong>${e.equipment_name}</strong><br><span class="chip">${e.equipment_category || ''}</span></td>
                    <td>${e.reservation_date}<br><span style="color:#64748b;font-size:0.68rem;">${formatTime(e.start_time)} – ${formatTime(e.end_time)}</span></td>
                    <td>${statusBadge(e.status)}</td>
                    <td>${action}</td>
                </tr>
            `;
        })
        .join('');
}