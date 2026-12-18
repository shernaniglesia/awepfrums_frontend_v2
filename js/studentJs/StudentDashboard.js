const studentState = {
    todaysClasses: [],
    myEquipmentReservations: [],
    search: '',
};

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
        status === 'returned'
            ? 'active'
            : status === 'reserved' || status === 'checked_out'
                ? 'restricted'
                : 'archived';
    return `<span class="status ${cls}">${label}</span>`;
}

initProtectedPage('student', () => {
    $('refreshBtn').onclick = () => loadStudentDashboard();

    $('classSearchInput').oninput = (e) => {
        studentState.search = e.target.value.trim().toLowerCase();
        renderTodaysClasses();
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
            await loadStudentDashboard();
        } catch (err) {
            toast(err.message || 'Failed to cancel equipment reservation', true);
            btn.disabled = false;
        }
    };

    loadStudentDashboard();
});

async function loadStudentDashboard() {
    try {
        const res = await api('/api/dashboard/student');
        const data = res.data;

        if (data.activeSemester) {
            const sem = data.activeSemester;
            $('semesterBanner').textContent = `Active Term: ${sem.semester_name} (${sem.school_year}) • Today: ${data.today}`;
        } else {
            $('semesterBanner').textContent = `No active semester • Today: ${data.today}`;
        }

        $('kpiTodaysClasses').textContent = data.counts.todaysClasses;
        $('kpiTodayDate').textContent = data.today;
        $('kpiAvailableRooms').textContent = `${data.counts.availableRooms} / ${data.counts.totalRooms}`;
        $('kpiRoomsSub').textContent = 'Rooms open for classes';
        $('kpiAvailableEquipments').textContent = `${data.counts.availableEquipments} / ${data.counts.totalEquipments}`;
        $('kpiEquipmentsSub').textContent = 'Ready to reserve';
        $('kpiMyEquip').textContent = data.counts.activeEquipmentReservations;

        studentState.todaysClasses = data.todaysClasses || [];
        studentState.myEquipmentReservations = data.myEquipmentReservations || [];

        renderTodaysClasses();
        renderEquipmentReservations();
    } catch (err) {
        toast(err.message || 'Failed to load student dashboard', true);
    }
}

function renderTodaysClasses() {
    const tbody = $('todaysClassesBody');
    const q = studentState.search;

    const filtered = studentState.todaysClasses.filter((c) => {
        if (!q) return true;
        return (
            (c.subject_code || '').toLowerCase().includes(q) ||
            (c.section_name || '').toLowerCase().includes(q) ||
            (c.room_name || '').toLowerCase().includes(q) ||
            (c.instructor_name || '').toLowerCase().includes(q)
        );
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">No matching classes today.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered
        .map(
            (c) => `
            <tr>
                <td>${formatTime(c.start_time)} – ${formatTime(c.end_time)}</td>
                <td><strong>${c.subject_code}</strong> <span class="chip">${c.section_name}</span></td>
                <td><strong>${c.room_name}</strong></td>
                <td>${c.instructor_name}</td>
            </tr>
        `
        )
        .join('');
}

function renderEquipmentReservations() {
    const tbody = $('myEquipResBody');
    const items = studentState.myEquipmentReservations;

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