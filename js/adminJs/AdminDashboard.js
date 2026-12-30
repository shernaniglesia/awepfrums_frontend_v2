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

function formatTimestamp(ts) {
    if (!ts) return '-';
    return new Date(ts).toLocaleString('en-PH', {
        timeZone: 'Asia/Manila',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });
}

initProtectedPage('admin', () => {
    $('refreshDashboardBtn').onclick = () => loadDashboard();

    $('pendingRoomResBody').onclick = async (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const id = btn.dataset.id;
        const status = btn.dataset.action; // 'approved' | 'rejected'

        btn.disabled = true;
        try {
            await api(`/api/room-reservations/${id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status }),
            });
            toast(`Room reservation ${status}`);
            await loadDashboard();
        } catch (err) {
            toast(err.message || 'Failed to update reservation', true);
            btn.disabled = false;
        }
    };

    loadDashboard();
});

async function loadDashboard() {
    try {
        const res = await api('/api/dashboard/admin');
        const data = res.data;

        if (data.activeSemester) {
            const sem = data.activeSemester;
            $('semesterBanner').textContent = `Active Term: ${sem.semester_name} (${sem.school_year}) • Today: ${data.today}`;
        } else {
            $('semesterBanner').textContent = `No active semester configured • Today: ${data.today}`;
        }

        const { users, rooms, equipments, roomReservations, equipmentReservations } = data.counts;

        $('kpiActiveUsers').textContent = users.active;
        $('kpiUsersSub').textContent = `${users.pending} pending approval • ${users.total} total`;

        $('kpiAvailableRooms').textContent = `${rooms.available} / ${rooms.total}`;
        $('kpiRoomsSub').textContent = `${rooms.maintenance} maintenance • ${rooms.unavailable} unavailable`;

        $('kpiAvailableEquipments').textContent = `${equipments.available} / ${equipments.total}`;
        $('kpiEquipmentsSub').textContent = `${equipments.in_use} in use • ${equipments.maintenance} maintenance`;

        $('kpiPendingRoomRes').textContent = roomReservations.pending;
        $('kpiRoomResSub').textContent = `${roomReservations.upcomingApproved} upcoming approved`;

        $('kpiEquipBookings').textContent = equipmentReservations.reserved + equipmentReservations.checkedOut;
        $('kpiEquipResSub').textContent = `${equipmentReservations.reserved} reserved • ${equipmentReservations.checkedOut} checked out`;

        $('todaysScheduleHeading').textContent = `Today's Class Schedule (${data.today})`;

        renderPendingReservations(data.pendingRoomReservations || []);
        renderTodaysSchedules(data.todaysSchedules || []);
        renderRecentLogs(data.recentLogs || []);
    } catch (err) {
        toast(err.message || 'Failed to load dashboard data', true);
    }
}

function renderPendingReservations(items) {
    const tbody = $('pendingRoomResBody');
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No pending room reservations.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map(
            (r) => `
            <tr>
                <td><strong>${r.room_name}</strong><br><span style="color:#64748b;font-size:0.68rem;">${r.subject_code} (${r.section_name})</span></td>
                <td>${r.instructor_name}</td>
                <td>${r.reservation_date}<br><span style="color:#64748b;font-size:0.68rem;">${formatTime(r.start_time)} – ${formatTime(r.end_time)}</span></td>
                <td>
                    <div class="actions">
                        <button class="mainContentButton primary" data-action="approved" data-id="${r.id}">Approve</button>
                        <button class="mainContentButton danger" data-action="rejected" data-id="${r.id}">Reject</button>
                    </div>
                </td>
            </tr>
        `
        )
        .join('');
}

function renderTodaysSchedules(items) {
    const tbody = $('todaysScheduleBody');
    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No classes scheduled today.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map(
            (s) => `
            <tr>
                <td>${formatTime(s.start_time)} – ${formatTime(s.end_time)}</td>
                <td><strong>${s.room_name}</strong></td>
                <td><strong>${s.subject_code}</strong> <span class="chip">${s.section_name}</span></td>
                <td>${s.instructor_name}</td>
            </tr>
        `
        )
        .join('');
}

function renderRecentLogs(logs) {
    const tbody = $('recentLogsBody');
    if (logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No recent activity logs.</td></tr>`;
        return;
    }

    tbody.innerHTML = logs
        .map(
            (log) => `
            <tr>
                <td>${formatTimestamp(log.created_at)}</td>
                <td><strong>${log.actor_name}</strong></td>
                <td><span class="status active">${String(log.role_used).toUpperCase()}</span></td>
                <td><span class="chip">${log.module}</span></td>
                <td>${log.action}</td>
            </tr>
        `
        )
        .join('');
}