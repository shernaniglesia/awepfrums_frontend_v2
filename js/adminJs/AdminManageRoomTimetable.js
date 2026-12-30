const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get('roomId');
const roomName = urlParams.get('roomName') || 'CL 1';

const semesterData = {};
urlParams.forEach((value, key) => {
    if (key !== 'roomId' && key !== 'roomName') {
        semesterData[key] = value;
    }
});

function buildReturnQuery() {
    const params = new URLSearchParams({
        ...(roomId && { roomId }),
        ...(roomName && { roomName }),
        ...semesterData,
    });
    return params.toString();
}

const START_HOUR = 7;
const END_HOUR = 19;
const HOUR_HEIGHT = 50;
const VISIBLE_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SHORT_DAY_MAP = {
    Monday: 'MON',
    Tuesday: 'TUE',
    Wednesday: 'WED',
    Thursday: 'THU',
    Friday: 'FRI',
    Saturday: 'SAT',
    Sunday: 'SUN',
};
const DAY_BUTTONS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const state = {
    weekStart: null,
    weekEnd: null,
    timetable: {},
    roomSchedules: [],
    subjects: [],
    instructors: [],
    sections: [],
    activeSemesterId: semesterData.id,
    scheduleMode: 'recurring',
    selectedDays: [],
    editMode: false,
    editScheduleId: null,
    activeSlot: null,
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

function isAsynchronous(item) {
    return String(item?.delivery_mode || '').toLowerCase() === 'asynchronous';
}

function filterSynchronousTimetable(rawTimetable = {}) {
    const cleaned = {};
    VISIBLE_DAYS.forEach((day) => {
        const list = Array.isArray(rawTimetable[day]) ? rawTimetable[day] : [];
        cleaned[day] = list.filter((item) => !isAsynchronous(item));
    });
    return cleaned;
}

function getMondayOfDate(dateInput) {
    const baseStr = dateInput || ManilaTime.getTodayStr();
    const d = new Date(`${baseStr}T12:00:00Z`);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setUTCDate(d.getUTCDate() + diff);
    return d.toISOString().split('T')[0];
}

function shiftDateDays(dateStr, deltaDays) {
    const d = new Date(`${dateStr}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return d.toISOString().split('T')[0];
}

function formatShortMonthDay(dateStr) {
    if (!dateStr) return '';
    const d = new Date(`${dateStr}T12:00:00Z`);
    return d.toLocaleDateString('en-US', {
        timeZone: 'Asia/Manila',
        month: 'short',
        day: 'numeric',
    });
}

function formatHourLabel(hour24) {
    const suffix = hour24 >= 12 ? 'PM' : 'AM';
    const h12 = hour24 % 12 || 12;
    return `${h12}:00 ${suffix}`;
}

function formatShortTime(timeStr) {
    if (!timeStr) return '';
    const [hStr, mStr] = String(timeStr).split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
}

function formatInstructorShort(fullName) {
    if (!fullName) return '';
    const parts = String(fullName).trim().split(/\s+/);
    if (parts.length === 1) return parts[0];
    const firstInitial = parts[0][0] ? `${parts[0][0].toUpperCase()}.` : '';
    return `${firstInitial}`.trim();
}

function timeToHoursFromStart(timeStr) {
    const [h = 0, m = 0, s = 0] = String(timeStr).split(':').map(Number);
    return h + m / 60 + s / 3600 - START_HOUR;
}

function renderDayButtons() {
    const container = $('daysContainer');
    container.innerHTML = '';
    DAY_BUTTONS.forEach((label) => {
        const btn = document.createElement('div');
        btn.className = 'day-pill' + (state.selectedDays.includes(label) ? ' selected' : '');
        btn.textContent = label;
        btn.onclick = () => {
            if (state.selectedDays.includes(label)) {
                state.selectedDays = state.selectedDays.filter((x) => x !== label);
                btn.classList.remove('selected');
            } else {
                state.selectedDays.push(label);
                btn.classList.add('selected');
            }
        };
        container.appendChild(btn);
    });
}

initProtectedPage('admin', async () => {
    renderDayButtons();
    bindEvents();

    if (!roomId) {
        window.location.href = 'AdminManageRoom.html';
        return;
    }

    state.weekStart = getMondayOfDate(null);
    state.weekEnd = shiftDateDays(state.weekStart, 6);

    await loadDropdownData();
    await loadTimetable();
});

function bindEvents() {
    $('prevWeekBtn').onclick = async () => {
        state.weekStart = shiftDateDays(state.weekStart, -7);
        state.weekEnd = shiftDateDays(state.weekStart, 6);
        await loadTimetable();
    };

    $('nextWeekBtn').onclick = async () => {
        state.weekStart = shiftDateDays(state.weekStart, 7);
        state.weekEnd = shiftDateDays(state.weekStart, 6);
        await loadTimetable();
    };

    $('weekRangeLabel').onclick = async () => {
        state.weekStart = getMondayOfDate(null);
        state.weekEnd = shiftDateDays(state.weekStart, 6);
        await loadTimetable();
    };

    $('modeRecurringBtn').onclick = () => {
        if (!state.editMode) setScheduleMode('recurring');
    };

    $('modeSingleBtn').onclick = () => {
        if (!state.editMode) {
            if (!$('singleDateInput').value) {
                $('singleDateInput').value = state.weekStart || ManilaTime.getTodayStr();
            }
            setScheduleMode('single');
        }
    };

    $('addScheduleBtn').onclick = () => {
        state.editMode = false;
        state.editScheduleId = null;
        $('dialogTitle').textContent = `Add Schedule — ${roomName}`;
        $('saveScheduleBtn').textContent = 'Add Schedule';
        $('scheduleForm').reset();
        $('deliveryMode').value = 'synchronous';
        $('singleDateInput').value = state.weekStart || ManilaTime.getTodayStr();
        state.selectedDays = [];
        renderDayButtons();
        setScheduleMode('recurring', { lockMode: false });
        $('scheduleDialog').showModal();
    };

    $('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => $('scheduleDialog').close();
    $('scheduleForm').onsubmit = handleScheduleSubmit;

    $('closeSlotDetailBtn').onclick = $('closeSlotDetailFooterBtn').onclick = () =>
        $('slotDetailDialog').close();

    $('editSlotBtn').onclick = () => {
        if (!state.activeSlot) return;
        const match = state.roomSchedules.find(
            (s) => Number(s.schedule_id) === Number(state.activeSlot.schedule_id)
        );
        $('slotDetailDialog').close();
        if (match) {
            openEditScheduleModal(match);
        }
    };

    $('deleteOccurrenceBtn').onclick = async () => {
        if (!state.activeSlot || !state.activeSlot.occurrence_id) return;
        try {
            await api(`/api/schedules/${state.activeSlot.occurrence_id}/sched`, {
                method: 'DELETE',
            });
            toast('Class occurrence removed');
            $('slotDetailDialog').close();
            await loadTimetable();
        } catch (err) {
            toast(err.message || 'Failed to remove occurrence', true);
        }
    };

    $('printTimetableBtn').onclick = () => {
        window.print();
    };
}

function setScheduleMode(mode, { lockMode = false } = {}) {
    state.scheduleMode = mode === 'single' ? 'single' : 'recurring';

    const isSingle = state.scheduleMode === 'single';
    $('modeRecurringBtn').classList.toggle('active', !isSingle);
    $('modeSingleBtn').classList.toggle('active', isSingle);

    $('modeRecurringBtn').disabled = lockMode && isSingle;
    $('modeSingleBtn').disabled = lockMode && !isSingle;

    $('singleDateField').style.display = isSingle ? 'flex' : 'none';
    $('singleDateInput').required = isSingle;
    $('recurringDaysField').style.display = isSingle ? 'none' : 'block';
}

async function loadDropdownData() {
    try {
        const [subjRes, usersRes, secRes, semRes] = await Promise.all([
            api('/api/subjects?includeArchived=false'),
            api('/api/users?status=active'),
            api('/api/year-sections?includeArchived=false'),
            api('/api/semesters?includeArchived=false'),
        ]);

        state.subjects = subjRes.data || [];
        $('subjectSelect').innerHTML =
            '<option value="">Select subject…</option>' +
            state.subjects
                .map((s) => `<option value="${s.id}">${s.subject_code}</option>`)
                .join('');

        const users = usersRes.data || usersRes.users || [];
        state.instructors = users.filter((u) => {
            const roles = Array.isArray(u.roles)
                ? u.roles
                : typeof u.role === 'string'
                    ? u.role.split(',').map((r) => r.trim())
                    : [];
            return roles.includes('instructor') || u.role_used === 'instructor';
        });
        $('instructorSelect').innerHTML =
            '<option value="">Select instructor…</option>' +
            state.instructors
                .map((i) => {
                    const name = `${i.first_name || ''} ${i.last_name || ''}`.trim() || i.email;
                    return `<option value="${i.id}">${name}</option>`;
                })
                .join('');

        state.sections = secRes.data || [];
        $('sectionSelect').innerHTML =
            '<option value="">Select year &amp; section…</option>' +
            state.sections
                .map((ys) => `<option value="${ys.id}">${ys.section_name}</option>`)
                .join('');

        if (!state.activeSemesterId) {
            const semesters = semRes.data || [];
            const active = semesters.find(
                (s) => Boolean(s.is_active) || Number(s.is_active) === 1
            );
            if (active) state.activeSemesterId = active.id;
        }
    } catch (err) {
        toast(err.message || 'Failed to load form options', true);
    }
}

async function loadTimetable() {
    try {
        const query = new URLSearchParams({
            weekStart: state.weekStart,
            weekEnd: state.weekEnd,
        }).toString();

        const [ttRes, roomSchedRes] = await Promise.all([
            api(`/api/schedules/${roomId}/timetable?${query}`),
            api(`/api/schedules/roomsched/${roomId}`),
        ]);

        const payload = ttRes.data || ttRes;

        state.timetable = filterSynchronousTimetable(payload.timetable || {});
        //state.roomSchedules = roomSchedRes.data || roomSchedRes || [];

        const rawRoomSchedules = roomSchedRes.data || roomSchedRes || [];
        state.roomSchedules = Array.isArray(rawRoomSchedules)
            ? rawRoomSchedules.filter((item) => !isAsynchronous(item))
            : [];

        const sem = payload.semester;
        if (sem) {
            state.activeSemesterId = state.activeSemesterId || sem.id;
            $('roomSemesterHeading').textContent = `${roomName} - ${sem.semester_name}, SY: ${sem.school_year}`;
        } else {
            const semName = semesterData.semester_name || semesterData.sem_semester || 'Active Semester';
            const sy = semesterData.school_year || semesterData.sem_school_year || '';
            $('roomSemesterHeading').textContent = sy
                ? `${roomName} - ${semName}, SY: ${sy}`
                : `${roomName} - ${semName}`;
        }

        const startStr = payload.week_range?.start || state.weekStart;
        const endStr = payload.week_range?.end || state.weekEnd;
        $('weekRangeLabel').textContent = `${formatShortMonthDay(startStr)} - ${formatShortMonthDay(endStr)}`;

        renderCalendarGrid(startStr);
    } catch (err) {
        toast(err.message || 'Failed to load room timetable', true);
    }
}

function renderCalendarGrid(weekStartStr) {
    const board = $('calendarBoard');
    const todayStr = ManilaTime.getTodayStr();
    const totalHours = END_HOUR - START_HOUR;
    const totalHeight = totalHours * HOUR_HEIGHT;

    let html = '<div class="corner-spacer">TIME</div>';

    VISIBLE_DAYS.forEach((dayName, idx) => {
        const dateStr = shiftDateDays(weekStartStr, idx);
        const dayNum = new Date(`${dateStr}T12:00:00Z`).getUTCDate();
        const isToday = dateStr === todayStr;
        html += `
            <div class="day-col-header${isToday ? ' is-today' : ''}">
                ${SHORT_DAY_MAP[dayName]} ${dayNum}
            </div>
        `;
    });

    // Left time axis column
    html += `<div class="time-gutter" style="height: ${totalHeight}px;">`;
    for (let h = START_HOUR; h <= END_HOUR; h++) {
        const topPx = (h - START_HOUR) * HOUR_HEIGHT;

        html += `
        <div class="time-slot-label"
             style="top: ${topPx}px;">
            ${formatHourLabel(h)}
        </div>
    `;
    }
    html += '</div>';

    // Day columns with positioned schedule blocks
    VISIBLE_DAYS.forEach((dayName, idx) => {
        const dateStr = shiftDateDays(weekStartStr, idx);
        const items = state.timetable[dayName] || [];

        const blocksHtml = items
            .map((item, itemIdx) => {
                const startOffset = timeToHoursFromStart(item.start_time);
                const endOffset = timeToHoursFromStart(item.end_time);
                const clampedStart = Math.max(0, startOffset);
                const clampedEnd = Math.min(totalHours, endOffset);
                const topPx = clampedStart * HOUR_HEIGHT + 1;
                const heightPx = Math.max(
                    0,
                    (clampedEnd - clampedStart) * HOUR_HEIGHT - 2
                );

                const subjectLabel = item.subject_code || 'Reserved';
                const sectionLabel = item.section_name ? ` (${item.section_name})` : '';
                const titleText = `${subjectLabel}${sectionLabel}`;
                const instructorText = `${formatInstructorShort(item.first_name)} ${item.last_name}`;

                return `
                            <div class="schedule-block"
                                data-day="${dayName}"
                                data-idx="${itemIdx}"
                                style="top: ${topPx}px; height: ${heightPx}px;"
                                title="${titleText} — ${item.instructor || ''} (${formatShortTime(item.start_time)} - ${formatShortTime(item.end_time)})">
                                <div class="block-title">${titleText}</div>
                                <div class="block-instructor">${instructorText}</div>
                            </div>
                        `;
            })
            .join('');

        html += `<div class="day-canvas" data-date="${dateStr}" style="height: ${totalHeight}px;">${blocksHtml}</div>`;
    });

    board.innerHTML = html;

    board.querySelectorAll('.schedule-block').forEach((el) => {
        el.onclick = (e) => {
            e.stopPropagation();
            const dayName = el.dataset.day;
            const itemIdx = Number(el.dataset.idx);
            const slot = (state.timetable[dayName] || [])[itemIdx];
            if (slot) openSlotDetailModal(slot);
        };
    });
}

function openSlotDetailModal(slot) {
    state.activeSlot = slot;
    $('slotDetailTitle').textContent = `${slot.subject_code} (${slot.section_name || ''})`;

    $('slotDetailBody').innerHTML = `
                <div><strong>Date:</strong> ${slot.schedule_date || slot.reservation_date} (${slot.day_of_week || ''})</div>
                <div><strong>Time:</strong> ${formatShortTime(slot.start_time)} – ${formatShortTime(slot.end_time)}</div>
                <div><strong>Instructor:</strong> ${slot.instructor_name || '-'}</div>
                <div><strong>Delivery Mode:</strong> ${slot.delivery_mode || 'synchronous'}</div>
            `;

    const now = new Date();
    const eventStart = new Date(
        `${slot.schedule_date}T${slot.start_time}`
    );

    $('editSlotBtn').style.display = now > eventStart ? 'none' : 'inline-flex';
    $('deleteOccurrenceBtn').style.display = now > eventStart ? 'none' : 'inline-flex';
    $('slotDetailDialog').showModal();
}

function openEditScheduleModal(schedule) {
    state.editMode = true;
    state.editScheduleId = schedule.schedule_id;
    $('dialogTitle').textContent = `Edit Recurring Schedule — ${roomName}`;
    $('saveScheduleBtn').textContent = 'Update Schedule';
    setScheduleMode('recurring', { lockMode: true });

    $('subjectSelect').value = schedule.subject_id;
    $('instructorSelect').value = schedule.instructor_id;
    $('sectionSelect').value = schedule.section_id;
    $('startTime').value = String(schedule.start_time || '').slice(0, 5);
    $('endTime').value = String(schedule.end_time || '').slice(0, 5);
    $('deliveryMode').value = schedule.delivery_mode || 'synchronous';

    state.selectedDays = (schedule.days || []).map((d) => String(d).slice(0, 3));
    renderDayButtons();
    $('scheduleDialog').showModal();
}

async function handleScheduleSubmit(e) {
    e.preventDefault();

    if (!state.activeSemesterId) {
        toast('No active semester found.', true);
        return;
    }

    const startTime = $('startTime').value;
    const endTime = $('endTime').value;
    if (startTime >= endTime) {
        toast('End time must be later than start time.', true);
        return;
    }

    const basePayload = {
        semester_id: Number(state.activeSemesterId),
        room_id: Number(roomId),
        subject_id: Number($('subjectSelect').value),
        instructor_id: Number($('instructorSelect').value),
        section_id: Number($('sectionSelect').value),
        start_time: startTime,
        end_time: endTime,
        delivery_mode: $('deliveryMode').value,
    };

    const btn = $('saveScheduleBtn');
    btn.disabled = true;

    try {
        if (state.scheduleMode === 'single' && !state.editMode) {
            const date = $('singleDateInput').value;
            if (!date) {
                toast('Please choose a target date.', true);
                return;
            }
            await api('/api/schedules/addSingleDateSchedule', {
                method: 'POST',
                body: JSON.stringify({
                    ...basePayload,
                    date,
                }),
            });
            toast('Single-date schedule added successfully');
        } else {
            if (state.selectedDays.length === 0) {
                toast('Select at least one day of the week.', true);
                return;
            }
            const recurringPayload = {
                ...basePayload,
                days: state.selectedDays,
            };

            if (state.editMode && state.editScheduleId) {
                await api(`/api/schedules/${state.editScheduleId}`, {
                    method: 'PUT',
                    body: JSON.stringify(recurringPayload),
                });
                toast('Schedule updated successfully');
            } else {
                await api('/api/schedules', {
                    method: 'POST',
                    body: JSON.stringify(recurringPayload),
                });
                toast('Schedule added successfully');
            }
        }

        $('scheduleDialog').close();
        await loadTimetable();
    } catch (err) {
        toast(err.message || 'Failed to save schedule', true);
    } finally {
        btn.disabled = false;
    }
}