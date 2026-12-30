const state = {
    activeSemester: null,
    schedules: [],
    page: 1,
    limit: 10,
    total: 0,
    rooms: [],
    instructors: [],
    subjects: [],
    sections: [],
    selectedScheduleIds: new Set(),
    search: '',
    roomId: '',
    day: '',
    pendingAction: null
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

initProtectedPage('admin', async () => {
    bindEvents();
    await loadFormOptions();
    await loadSchedules();
});

function bindEvents() {
    $('searchInput').oninput = (e) => {
        state.search = e.target.value.trim();
        state.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => loadSchedules(), 200);
    };

    $('roomFilter').onchange = (e) => {
        state.roomId = e.target.value;
        state.page = 1;
        loadSchedules();
    };

    $('dayFilter').onchange = (e) => {
        state.day = e.target.value;
        state.page = 1;
        loadSchedules();
    };

    $('resetFiltersBtn').onclick = () => {
        state.search = '';
        state.roomId = '';
        state.day = '';
        state.page = 1;
        $('searchInput').value = '';
        $('roomFilter').value = '';
        $('dayFilter').value = '';
        loadSchedules();
    };

    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            loadSchedules();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            loadSchedules();
        }
    };

    $('pageSize').onchange = (e) => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadSchedules();
    };

    $('addScheduleBtn').onclick = () => {
        if (!state.activeSemester) {
            toast('No active semester found. Activate a semester first.', true);
            return;
        }
        $('dialogTitle').textContent = 'Add Schedule';
        $('scheduleId').value = '';
        $('scheduleForm').reset();
        $('deliveryMode').value = 'synchronous';
        updateSemesterLabels();
        $('scheduleDialog').showModal();
    };

    $('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => $('scheduleDialog').close();
    $('scheduleForm').onsubmit = handleSaveSchedule;

    $('closeConfirmBtn').onclick = $('confirmCancelBtn').onclick = () => $('confirmDialog').close();
    $('confirmProceedBtn').onclick = handleConfirmAction;

    $('selectAllSchedules').onchange = (e) => {
        const checked = e.target.checked;
        if (checked) {
            state.schedules.forEach((r) => state.selectedScheduleIds.add(Number(r.schedule_id)));
        } else {
            state.schedules.forEach((r) => state.selectedScheduleIds.delete(Number(r.schedule_id)));
        }
        syncSelectionUI();
        renderTable();
    };

    $('bulkDeleteBtn').onclick = () => {
        if (state.selectedScheduleIds.size === 0) return;
        state.pendingAction = {
            type: 'bulk-delete',
            ids: Array.from(state.selectedScheduleIds),
        };
        $('confirmTitle').textContent = 'Delete Selected Schedules';
        $('confirmMessage').textContent = `Delete ${state.selectedScheduleIds.size} selected recurring schedule(s) and all of their occurrences?`;
        $('confirmProceedBtn').className = 'danger mainContentButton';
        $('confirmProceedBtn').textContent = 'Delete Schedules';
        $('confirmDialog').showModal();
    };

    $('schedulesTableBody').onchange = (e) => {
        const cb = e.target.closest('input[type="checkbox"][data-schedule-id]');
        if (!cb) return;
        const schedId = Number(cb.dataset.scheduleId);
        if (cb.checked) {
            state.selectedScheduleIds.add(schedId);
        } else {
            state.selectedScheduleIds.delete(schedId);
        }
        syncSelectionUI();
    };

    $('schedulesTableBody').onclick = (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;

        const action = btn.dataset.action;
        if (action === 'edit') {
            const schedId = Number(btn.dataset.scheduleId);
            const occId = Number(btn.dataset.occurrenceId);
            openEditScheduleDialog(schedId, occId);
        } else if (action === 'remove-occurrence') {
            const occId = Number(btn.dataset.occurrenceId);
            const label = btn.dataset.label || 'this occurrence';
            state.pendingAction = { type: 'remove-occurrence', occurrenceId: occId };
            $('confirmTitle').textContent = 'Remove Class Occurrence';
            $('confirmMessage').textContent = `Remove ${label}? This only removes this specific date occurrence.`;
            $('confirmProceedBtn').className = 'danger mainContentButton';
            $('confirmProceedBtn').textContent = 'Remove';
            $('confirmDialog').showModal();
        }
    };
}

function updateSemesterLabels() {
    if (state.activeSemester) {
        const semLabel = `${state.activeSemester.semester_name} (${state.activeSemester.school_year})`;
        $('activeSemesterBanner').textContent = `Active Semester: ${semLabel} — schedules automatically use this active term.`;
        $('modalSemesterInfo').textContent = `Semester: ${semLabel}`;
    } else {
        $('activeSemesterBanner').textContent = 'Active Semester: None active';
        $('modalSemesterInfo').textContent = 'No active semester available.';
    }
}

async function loadFormOptions() {
    try {
        const [semRes, roomRes, userRes, subjRes, secRes] = await Promise.all([
            api('/api/semesters?includeArchived=false'),
            api('/api/rooms?includeArchived=false'),
            api('/api/users?status=active'),
            api('/api/subjects?includeArchived=false'),
            api('/api/year-sections?includeArchived=false'),
        ]);

        const semesters = semRes.data || [];
        state.activeSemester =
            semesters.find((s) => Boolean(s.is_active) || Number(s.is_active) === 1) || null;
        updateSemesterLabels();

        state.rooms = (roomRes.data || []).filter((r) => r.status === 'available');
        $('roomSelect').innerHTML =
            '<option value="">Select room…</option>' +
            state.rooms.map((r) => `<option value="${r.id}">${r.room_name}</option>`).join('');

        $('roomFilter').innerHTML =
            '<option value="">All rooms</option>' +
            (roomRes.data || []).map((r) => `<option value="${r.id}">${r.room_name}</option>`).join('');

        const users = userRes.data || userRes.users || [];
        state.instructors = users.filter((u) => {
            const roles = Array.isArray(u.roles)
                ? u.roles
                : typeof u.role === 'string'
                    ? u.role.split(',').map((x) => x.trim())
                    : [];
            return roles.includes('instructor') || u.role_used === 'instructor';
        });
        $('instructorSelect').innerHTML =
            '<option value="">Select instructor…</option>' +
            state.instructors
                .map((ins) => {
                    const name = `${ins.first_name || ''} ${ins.last_name || ''}`.trim() || ins.email;
                    return `<option value="${ins.id}">${name}</option>`;
                })
                .join('');

        state.subjects = subjRes.data || [];
        $('subjectSelect').innerHTML =
            '<option value="">Select subject…</option>' +
            state.subjects
                .map((s) => `<option value="${s.id}">${s.subject_code} — ${s.subject_description}</option>`)
                .join('');

        state.sections = secRes.data || [];
        $('sectionSelect').innerHTML =
            '<option value="">Select section…</option>' +
            state.sections.map((sec) => `<option value="${sec.id}">${sec.section_name}</option>`).join('');
    } catch (err) {
        toast(err.message || 'Failed to load form options', true);
    }
}

async function loadSchedules() {
    try {
        const params = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            ...(state.search && { search: state.search }),
            ...(state.roomId && { roomId: state.roomId }),
            ...(state.day && { day: state.day }),
        });

        const res = await api(`/api/schedules/allSchedules?${params.toString()}`);
        state.schedules = res.data || [];
        state.total = res.total ?? state.schedules.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load schedules', true);
        $('schedulesTableBody').innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--danger);">Error loading schedules.</td></tr>`;
    }
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} upcoming class occurrence(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function syncSelectionUI() {
    const count = state.selectedScheduleIds.size;
    $('bulkDeleteBtn').style.display = count > 0 ? 'inline' : 'none';
    $('bulkDeleteBtn').textContent = `Delete Selected (${count})`;
    $('addScheduleBtn').style.display = count > 0 ? 'none' : 'inline';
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
    const tbody = $('schedulesTableBody');

    if (state.schedules.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted);">No schedules match your filter criteria.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.schedules
        .map((row) => {
            const schedId = Number(row.schedule_id);
            const isChecked = state.selectedScheduleIds.has(schedId);
            const modeLabel = row.delivery_mode === 'asynchronous' ? 'ASYNC' : 'SYNC';
            const modeClass = row.delivery_mode === 'asynchronous' ? 'inactive' : 'active';
            const removeLabel = `${row.subject_code} on ${row.schedule_date} (${formatTime(row.start_time)})`;

            return `
                <tr>
                    <td>
                        <input type="checkbox" data-schedule-id="${schedId}" ${isChecked ? 'checked' : ''} aria-label="Select schedule ${schedId}">
                    </td>
                    <td><strong>${row.schedule_date}</strong><br><span style="color:#64748b;font-size:0.7rem;">${row.day_of_week}</span></td>
                    <td>${formatTime(row.start_time)} – ${formatTime(row.end_time)}</td>
                    <td><strong>${row.subject_code}</strong><br><span style="color:#64748b;font-size:0.7rem;">${row.subject_description || ''}</span></td>
                    <td><span class="chip">${row.section_name}</span></td>
                    <td>${row.instructor_name}</td>
                    <td><strong>${row.room_name}</strong></td>
                    <td><span class="status ${modeClass}">${modeLabel}</span></td>
                    <td>
                        <div class="actions">
                            <button class="mainContentButton" data-action="edit" data-schedule-id="${schedId}" data-occurrence-id="${row.occurrence_id}">Edit</button>
                            <button class="mainContentButton danger" data-action="remove-occurrence" data-occurrence-id="${row.occurrence_id}" data-label="${removeLabel.replace(/"/g, '&quot;')}">Remove</button>
                        </div>
                    </td>
                </tr>
            `;
        })
        .join('');
}

function getSelectedDays() {
    return Array.from(document.querySelectorAll('#daysCheckboxGroup input[name="days"]:checked')).map(
        (cb) => cb.value
    );
}

function setSelectedDays(daysArray = []) {
    const set = new Set(daysArray);
    document.querySelectorAll('#daysCheckboxGroup input[name="days"]').forEach((cb) => {
        cb.checked = set.has(cb.value);
    });
}

async function openEditScheduleDialog(scheduleId, occurrenceId) {
    const occ = state.schedules.find((r) => Number(r.occurrence_id) === Number(occurrenceId));
    if (!occ) return;

    $('dialogTitle').textContent = 'Edit Recurring Schedule';
    $('scheduleId').value = scheduleId;
    $('roomSelect').value = occ.room_id;
    $('instructorSelect').value = occ.instructor_id;
    $('subjectSelect').value = occ.subject_id;
    $('sectionSelect').value = occ.section_id;
    $('startTime').value = String(occ.start_time).slice(0, 5);
    $('endTime').value = String(occ.end_time).slice(0, 5);
    $('deliveryMode').value = occ.delivery_mode || 'synchronous';

    const matchedDays = state.schedules
        .filter((r) => Number(r.schedule_id) === Number(scheduleId))
        .map((r) => r.day_of_week);
    setSelectedDays(matchedDays.length > 0 ? matchedDays : [occ.day_of_week]);

    updateSemesterLabels();
    $('scheduleDialog').showModal();
}

async function handleSaveSchedule(e) {
    e.preventDefault();

    if (!state.activeSemester) {
        toast('No active semester available.', true);
        return;
    }

    const days = getSelectedDays();
    if (days.length === 0) {
        toast('Please select at least one day of the week.', true);
        return;
    }

    const id = $('scheduleId').value;
    const isEdit = Boolean(id);
    const saveBtn = $('saveScheduleBtn');

    const payload = {
        semester_id: Number(state.activeSemester.id),
        room_id: Number($('roomSelect').value),
        instructor_id: Number($('instructorSelect').value),
        subject_id: Number($('subjectSelect').value),
        section_id: Number($('sectionSelect').value),
        start_time: $('startTime').value,
        end_time: $('endTime').value,
        delivery_mode: $('deliveryMode').value,
        days,
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    try {
        if (isEdit) {
            await api(`/api/schedules/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload),
            });
            toast('Schedule updated successfully');
        } else {
            await api('/api/schedules', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            toast('Schedule created successfully');
        }
        $('scheduleDialog').close();
        await loadSchedules();
    } catch (err) {
        toast(err.message || 'Failed to save schedule', true);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Schedule';
    }
}

async function handleConfirmAction() {
    if (!state.pendingAction) return;
    const action = state.pendingAction;
    const btn = $('confirmProceedBtn');
    btn.disabled = true;

    try {
        if (action.type === 'remove-occurrence') {
            await api(`/api/schedules/${action.occurrenceId}/sched`, { method: 'DELETE' });
            toast('Occurrence removed');
        } else if (action.type === 'bulk-delete') {
            const query = encodeURIComponent(action.ids.join(','));
            await api(`/api/schedules?ids=${query}`, { method: 'DELETE' });
            state.selectedScheduleIds.clear();
            syncSelectionUI();
            toast('Selected schedules deleted');
        }
        state.pendingAction = null;
        $('confirmDialog').close();
        await loadSchedules();
    } catch (err) {
        toast(err.message || 'Action failed', true);
    } finally {
        btn.disabled = false;
    }
}