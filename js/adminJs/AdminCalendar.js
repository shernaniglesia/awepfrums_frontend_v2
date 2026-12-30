const START_HOUR = 7;
const END_HOUR = 19;
const HOUR_HEIGHT = 58;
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
    selectedRoomId: '',
    weekStart: null,
    weekEnd: null,
    monthYear: null,
    monthIndex: null,
    rawTimetable: {},
    allSchedules: [],
    rooms: [],
    subjects: [],
    instructors: [],
    sections: [],
    activeSemesterId: null,
    activeSemesterInfo: null,
    scheduleMode: 'recurring',
    selectedDays: [],
    filters: {
        deliveryMode: '',
        sectionId: '',
        subjectId: '',
        instructorId: '',
    },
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
    const normalized = ManilaTime.formatDate(dateStr);
    const d = new Date(`${normalized}T12:00:00Z`);
    return d.toLocaleDateString('en-US', {
        timeZone: ManilaTime.timeZone,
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

function matchesActiveFilters(item) {
    const f = state.filters;
    if (f.deliveryMode && String(item.delivery_mode || '').toLowerCase() !== f.deliveryMode.toLowerCase()) {
        return false;
    }
    if (f.sectionId && Number(item.section_id) !== Number(f.sectionId)) {
        return false;
    }
    if (f.subjectId && Number(item.subject_id) !== Number(f.subjectId)) {
        return false;
    }
    if (f.instructorId && Number(item.instructor_id) !== Number(f.instructorId)) {
        return false;
    }
    return true;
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

function setScheduleMode(mode) {
    state.scheduleMode = mode === 'single' ? 'single' : 'recurring';
    const isSingle = state.scheduleMode === 'single';
    $('modeRecurringBtn').classList.toggle('active', !isSingle);
    $('modeSingleBtn').classList.toggle('active', isSingle);
    $('singleDateField').style.display = isSingle ? 'flex' : 'none';
    $('singleDateInput').required = isSingle;
    $('recurringDaysField').style.display = isSingle ? 'none' : 'block';
}

initProtectedPage('admin', async () => {
    renderDayButtons();
    bindEvents();

    const today = ManilaTime.getTodayStr();
    const [yStr, mStr] = today.split('-');
    state.monthYear = Number(yStr);
    state.monthIndex = Number(mStr) - 1;
    state.weekStart = getMondayOfDate(today);
    state.weekEnd = shiftDateDays(state.weekStart, 6);

    await loadDropdowns();
    await refreshCalendarView();
});

function bindEvents() {
    $('roomSelectFilter').onchange = async (e) => {
        state.selectedRoomId = e.target.value;
        await refreshCalendarView();
    };

    $('deliveryModeFilter').onchange = (e) => {
        state.filters.deliveryMode = e.target.value;
        renderActiveView();
    };

    $('sectionFilter').onchange = (e) => {
        state.filters.sectionId = e.target.value;
        renderActiveView();
    };

    $('subjectFilter').onchange = (e) => {
        state.filters.subjectId = e.target.value;
        renderActiveView();
    };

    $('instructorFilter').onchange = (e) => {
        state.filters.instructorId = e.target.value;
        renderActiveView();
    };

    $('resetFiltersBtn').onclick = () => {
        state.filters = { deliveryMode: '', sectionId: '', subjectId: '', instructorId: '' };
        $('deliveryModeFilter').value = '';
        $('sectionFilter').value = '';
        $('subjectFilter').value = '';
        $('instructorFilter').value = '';
        renderActiveView();
    };

    $('prevPeriodBtn').onclick = async () => {
        if (state.selectedRoomId) {
            state.weekStart = shiftDateDays(state.weekStart, -7);
            state.weekEnd = shiftDateDays(state.weekStart, 6);
            await loadRoomTimetable();
        } else {
            if (state.monthIndex === 0) {
                state.monthIndex = 11;
                state.monthYear -= 1;
            } else {
                state.monthIndex -= 1;
            }
            renderMonthCalendarOnly();
        }
    };

    $('nextPeriodBtn').onclick = async () => {
        if (state.selectedRoomId) {
            state.weekStart = shiftDateDays(state.weekStart, 7);
            state.weekEnd = shiftDateDays(state.weekStart, 6);
            await loadRoomTimetable();
        } else {
            if (state.monthIndex === 11) {
                state.monthIndex = 0;
                state.monthYear += 1;
            } else {
                state.monthIndex += 1;
            }
            renderMonthCalendarOnly();
        }
    };

    $('periodRangeLabel').onclick = async () => {
        const today = ManilaTime.getTodayStr();
        if (state.selectedRoomId) {
            state.weekStart = getMondayOfDate(today);
            state.weekEnd = shiftDateDays(state.weekStart, 6);
            await loadRoomTimetable();
        } else {
            const [yStr, mStr] = today.split('-');
            state.monthYear = Number(yStr);
            state.monthIndex = Number(mStr) - 1;
            renderMonthCalendarOnly();
        }
    };

    $('modeRecurringBtn').onclick = () => setScheduleMode('recurring');
    $('modeSingleBtn').onclick = () => {
        if (!$('singleDateInput').value) {
            $('singleDateInput').value = ManilaTime.getTodayStr();
        }
        setScheduleMode('single');
    };

    $('addScheduleBtn').onclick = () => {
        $('dialogTitle').textContent = 'Add Schedule';
        $('saveScheduleBtn').textContent = 'Add Schedule';
        $('scheduleForm').reset();
        if (state.selectedRoomId) {
            $('modalRoomSelect').value = state.selectedRoomId;
        }
        $('deliveryMode').value = 'synchronous';
        $('singleDateInput').value = ManilaTime.getTodayStr();
        state.selectedDays = [];
        renderDayButtons();
        setScheduleMode('recurring');
        $('scheduleDialog').showModal();
    };

    $('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => $('scheduleDialog').close();
    $('scheduleForm').onsubmit = handleAddSchedule;

    $('closeSlotDetailBtn').onclick = $('closeSlotDetailFooterBtn').onclick = () =>
        $('slotDetailDialog').close();

    $('printTimetableBtn').onclick = () => {
        if (!state.selectedRoomId) {
            toast('Tip: Select a specific room to print its weekly timetable grid.', false);
        }
        window.print();
    };
}

async function loadDropdowns() {
    try {
        const [roomsRes, subjRes, usersRes, secRes, semRes] = await Promise.all([
            api('/api/rooms'),
            api('/api/subjects?includeArchived=false'),
            api('/api/users?status=active'),
            api('/api/year-sections?includeArchived=false'),
            api('/api/semesters?includeArchived=false'),
        ]);

        state.rooms = roomsRes.data || [];
        $('roomSelectFilter').innerHTML =
            '<option value="">All Rooms (Calendar Only)</option>' +
            state.rooms.map((r) => `<option value="${r.id}">${r.room_name}</option>`).join('');
        $('modalRoomSelect').innerHTML =
            '<option value="">Select room…</option>' +
            state.rooms.map((r) => `<option value="${r.id}">${r.room_name}</option>`).join('');

        state.subjects = subjRes.data || [];
        $('subjectSelect').innerHTML =
            '<option value="">Select subject…</option>' +
            state.subjects.map((s) => `<option value="${s.id}">${s.subject_code}</option>`).join('');
        $('subjectFilter').innerHTML =
            '<option value="">All Subjects</option>' +
            state.subjects.map((s) => `<option value="${s.id}">${s.subject_code}</option>`).join('');

        const users = usersRes.data || usersRes.users || [];
        state.instructors = users.filter((u) => {
            const roles = Array.isArray(u.roles)
                ? u.roles
                : typeof u.role === 'string'
                    ? u.role.split(',').map((r) => r.trim())
                    : [];
            return roles.includes('instructor') || u.role_used === 'instructor';
        });
        const instOptions = state.instructors
            .map((i) => {
                const name = `${i.first_name || ''} ${i.last_name || ''}`.trim() || i.email;
                return `<option value="${i.id}">${name}</option>`;
            })
            .join('');
        $('instructorSelect').innerHTML = '<option value="">Select instructor…</option>' + instOptions;
        $('instructorFilter').innerHTML = '<option value="">All Instructors</option>' + instOptions;

        state.sections = secRes.data || [];
        $('sectionSelect').innerHTML =
            '<option value="">Select year &amp; section…</option>' +
            state.sections.map((ys) => `<option value="${ys.id}">${ys.section_name}</option>`).join('');
        $('sectionFilter').innerHTML =
            '<option value="">All Sections</option>' +
            state.sections.map((ys) => `<option value="${ys.id}">${ys.section_name}</option>`).join('');

        const semesters = semRes.data || [];
        const activeSem = semesters.find((s) => Boolean(s.is_active) || Number(s.is_active) === 1);
        if (activeSem) {
            state.activeSemesterId = activeSem.id;
            state.activeSemesterInfo = activeSem;
            $('calendarSubtitle').textContent = `Active Term: ${activeSem.semester_name}, SY: ${activeSem.school_year}`;
        } else {
            $('calendarSubtitle').textContent = 'Select a room to view its weekly timetable.';
        }
    } catch (err) {
        toast(err.message || 'Failed to load calendar options', true);
    }
}

async function refreshCalendarView() {
    if (state.selectedRoomId) {
        await loadRoomTimetable();
    } else {
        await loadAllSchedulesForCalendar();
        renderMonthCalendarOnly();
    }
}

function renderActiveView() {
    if (state.selectedRoomId) {
        renderWeeklyTimetable(state.weekStart);
    } else {
        renderMonthCalendarOnly();
    }
}

async function loadRoomTimetable() {
    try {
        const query = new URLSearchParams({
            weekStart: state.weekStart,
            weekEnd: state.weekEnd,
        }).toString();

        const res = await api(`/api/schedules/${state.selectedRoomId}/timetable?${query}`);
        const payload = res.data || res;

        // Keep BOTH synchronous and asynchronous schedules
        state.rawTimetable = payload.timetable || {};

        const roomObj = state.rooms.find((r) => String(r.id) === String(state.selectedRoomId));
        const rName = roomObj ? roomObj.room_name : 'Room';
        const sem = payload.semester || state.activeSemesterInfo;
        if (sem) {
            state.activeSemesterId = state.activeSemesterId || sem.id;
            $('calendarPageTitle').textContent = `${rName} — Weekly Timetable`;
            $('calendarSubtitle').textContent = `${rName} • ${sem.semester_name}, SY: ${sem.school_year}`;
        }

        const startStr = payload.week_range?.start || state.weekStart;
        const endStr = payload.week_range?.end || state.weekEnd;
        $('periodRangeLabel').textContent = `${formatShortMonthDay(startStr)} - ${formatShortMonthDay(endStr)}`;

        renderWeeklyTimetable(startStr);
    } catch (err) {
        toast(err.message || 'Failed to load room timetable', true);
    }
}

async function loadAllSchedulesForCalendar() {
    try {
        const res = await api('/api/schedules/allSchedules');
        const list = res.data || res || [];
        state.allSchedules = Array.isArray(list) ? list : [];
    } catch (_) {
        state.allSchedules = [];
    }

    $('calendarPageTitle').textContent = 'Academic Calendar (No Room Selected)';
    if (state.activeSemesterInfo) {
        $('calendarSubtitle').textContent = `Calendar View • ${state.activeSemesterInfo.semester_name}, SY: ${state.activeSemesterInfo.school_year}`;
    }
}

function renderWeeklyTimetable(weekStartStr) {
    const container = $('calendarViewContainer');
    container.innerHTML = '<div class="calendar-board" id="calendarBoard"></div>';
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

    html += `<div class="time-gutter" style="height: ${totalHeight}px;">`;
    for (let h = START_HOUR; h <= END_HOUR; h++) {
        const topPx = (h - START_HOUR) * HOUR_HEIGHT;
        html += `<div class="time-slot-label" style="top: ${topPx}px;">${formatHourLabel(h)}</div>`;
    }
    html += '</div>';

    const filteredByDay = {};
    VISIBLE_DAYS.forEach((dayName) => {
        filteredByDay[dayName] = (state.rawTimetable[dayName] || []).filter(matchesActiveFilters);
    });

    VISIBLE_DAYS.forEach((dayName, idx) => {
        const dateStr = shiftDateDays(weekStartStr, idx);
        const items = filteredByDay[dayName];

        const blocksHtml = items
            .map((item, itemIdx) => {
                const startOffset = timeToHoursFromStart(item.start_time);
                const endOffset = timeToHoursFromStart(item.end_time);
                const clampedStart = Math.max(0, startOffset);
                const clampedEnd = Math.min(totalHours, endOffset);
                const topPx = clampedStart * HOUR_HEIGHT + 1;
                const heightPx = Math.max(22, (clampedEnd - clampedStart) * HOUR_HEIGHT - 2);

                const mode = String(item.delivery_mode || 'synchronous').toLowerCase();
                const isAsync = mode === 'asynchronous';
                const subjectLabel = item.subject_code || 'Class';
                const sectionLabel = item.section_name ? ` (${item.section_name})` : '';
                const titleText = `${subjectLabel}${sectionLabel}`;
                const instName = `${formatInstructorShort(item.first_name)} ${item.last_name}`;

                return `
                            <div class="schedule-block${isAsync ? ' is-async' : ''}"
                                data-day="${dayName}"
                                data-idx="${itemIdx}"
                                style="top: ${topPx}px; height: ${heightPx}px;"
                                title="${titleText} — ${item.instructor_name} (${formatShortTime(item.start_time)} - ${formatShortTime(item.end_time)}) [${mode}]">
                                <div class="block-title">${titleText}</div>
                                <div class="block-instructor">${instName}</div>
                                <span class="block-mode-tag">${isAsync ? 'ASYNC' : 'SYNC'}</span>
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
            const slot = (filteredByDay[el.dataset.day] || [])[Number(el.dataset.idx)];
            if (slot) openSlotDetail(slot);
        };
    });
}

function renderMonthCalendarOnly() {
    const year = state.monthYear;
    const month = state.monthIndex;
    const firstOfMonth = new Date(Date.UTC(year, month, 1));
    const monthLabel = firstOfMonth.toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'long',
        year: 'numeric',
    });
    $('periodRangeLabel').textContent = monthLabel;

    const startDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
    const offsetFromMon = startDow === 0 ? 6 : startDow - 1;
    const gridStart = new Date(Date.UTC(year, month, 1 - offsetFromMon));
    const todayStr = ManilaTime.getTodayStr();

    const filteredEvents = state.allSchedules.filter(matchesActiveFilters);

    let html = '<div class="month-calendar-grid">';
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d) => {
        html += `<div class="month-dow-header">${d}</div>`;
    });

    for (let i = 0; i < 42; i++) {
        const cellDate = new Date(gridStart.getTime() + i * 86400000);
        const dateStr = cellDate.toISOString().split('T')[0];
        const inMonth = cellDate.getUTCMonth() === month;
        const isToday = dateStr === todayStr;

        const dayEvents = filteredEvents.filter(
            (ev) => String(ev.schedule_date || '').slice(0, 10) === dateStr
        );

        const pillsHtml = dayEvents
            .slice(0, 3)
            .map((ev) => {
                const isAsync = String(ev.delivery_mode || '').toLowerCase() === 'asynchronous';
                return `<div class="month-event-pill${isAsync ? ' is-async' : ''}" data-date="${dateStr}" data-id="${ev.occurrence_id || ev.id || ''}" title="${ev.subject_code || ''} (${ev.section_name || ''}) • ${formatShortTime(ev.start_time)}">${ev.subject_code || 'Schedule'} • ${formatShortTime(ev.start_time)}</div>`;
            })
            .join('');

        const moreHtml =
            dayEvents.length > 3
                ? `<span style="font-size:0.62rem;color:#64748b;">+${dayEvents.length - 3} more</span>`
                : '';

        html += `
                    <div class="month-day-cell${!inMonth ? ' outside-month' : ''}${isToday ? ' is-today' : ''}">
                        <span class="month-day-num">${cellDate.getUTCDate()}</span>
                        ${pillsHtml}
                        ${moreHtml}
                    </div>
                `;
    }

    html += '</div>';
    $('calendarViewContainer').innerHTML = html;

    $('calendarViewContainer').querySelectorAll('.month-event-pill').forEach((pill) => {
        pill.onclick = () => {
            const match = filteredEvents.find(
                (ev) => String(ev.occurrence_id || ev.id || '') === String(pill.dataset.id)
            );
            if (match) openSlotDetail(match);
        };
    });
}

function openSlotDetail(slot) {
    console.log(slot);
    $('slotDetailTitle').textContent = `${slot.subject_code || 'Schedule'} (${slot.section_name || ''})`;
    $('slotDetailBody').innerHTML = `
                <div><strong>Room:</strong> ${slot.room_name || '-'}</div>
                <div><strong>Date:</strong> ${slot.schedule_date || '-'} (${slot.day_of_week || ''})</div>
                <div><strong>Time:</strong> ${formatShortTime(slot.start_time)} – ${formatShortTime(slot.end_time)}</div>
                <div><strong>Instructor:</strong> ${slot.instructor_name || `${slot.first_name || ''} ${slot.last_name || ''}`.trim() || '-'}</div>
                <div><strong>Delivery Mode:</strong> ${slot.delivery_mode || 'synchronous'}</div>
            `;
    $('slotDetailDialog').showModal();
}

async function handleAddSchedule(e) {
    e.preventDefault();

    if (!state.activeSemesterId) {
        toast('No active semester found.', true);
        return;
    }

    const targetRoomId = Number($('modalRoomSelect').value || state.selectedRoomId);
    const subjectId = Number($('subjectSelect').value);
    const instructorId = Number($('instructorSelect').value);
    const sectionId = Number($('sectionSelect').value);
    const startTime = $('startTime').value;
    const endTime = $('endTime').value;
    const deliveryMode = $('deliveryMode').value;

    if (!targetRoomId || !subjectId || !instructorId || !sectionId || !startTime || !endTime) {
        toast('Please fill out all required schedule fields.', true);
        return;
    }

    if (startTime >= endTime) {
        toast('End time must be later than start time.', true);
        return;
    }

    const btn = $('saveScheduleBtn');
    btn.disabled = true;

    try {
        if (state.scheduleMode === 'single') {
            const dateVal = $('singleDateInput').value;
            if (!dateVal) {
                toast('Please select a target date.', true);
                btn.disabled = false;
                return;
            }

            await api('/api/schedules/addSingleDateSchedule', {
                method: 'POST',
                body: JSON.stringify({
                    semester_id: Number(state.activeSemesterId),
                    room_id: targetRoomId,
                    instructor_id: instructorId,
                    subject_id: subjectId,
                    section_id: sectionId,
                    date: dateVal,
                    start_time: startTime,
                    end_time: endTime,
                    delivery_mode: deliveryMode,
                }),
            });
            toast('Single-date schedule created successfully.');
        } else {
            if (state.selectedDays.length === 0) {
                toast('Please select at least one day of the week.', true);
                btn.disabled = false;
                return;
            }

            await api('/api/schedules', {
                method: 'POST',
                body: JSON.stringify({
                    semester_id: Number(state.activeSemesterId),
                    room_id: targetRoomId,
                    instructor_id: instructorId,
                    subject_id: subjectId,
                    section_id: sectionId,
                    start_time: startTime,
                    end_time: endTime,
                    delivery_mode: deliveryMode,
                    days: state.selectedDays,
                }),
            });
            toast('Recurring schedule created successfully.');
        }

        $('scheduleDialog').close();
        await refreshCalendarView();
    } catch (err) {
        toast(err.message || 'Failed to save schedule.', true);
    } finally {
        btn.disabled = false;
    }
}