const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get('roomId');
const roomName = urlParams.get('roomName') || 'CL 1';

const semesterData = {};
urlParams.forEach((value, key) => {
    if (key !== 'roomId' && key !== 'roomName') {
        semesterData[key] = value;
    }
});

const START_HOUR = 7;
const END_HOUR = 19;
const HOUR_HEIGHT = 50;//58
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

const state = {
    currentUserId: null,
    weekStart: null,
    weekEnd: null,
    timetable: {},
    roomSchedules: [],
    allSchedulesFlat: [],
    rooms: [],
    subjects: [],
    instructors: [],
    sections: [],
    sentRequests: [],
    incomingRequests: [],
    activeReqTab: 'sent',
    activeSemesterId: semesterData.id,
    activeSlot: null,
    pendingModalContext: null,
    //historyRequests: [],
};

let reloadDebounceTimer = null;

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

function isSlotUpcomingInManila(dateStr, startTimeStr = '00:00:00') {
    if (!dateStr) return false;
    const normalizedDate = String(dateStr).slice(0, 10);
    const normalizedTime = String(startTimeStr || '00:00:00').slice(0, 8).padEnd(8, ':00');
    const slotDateTime = `${normalizedDate} ${normalizedTime}`;
    return slotDateTime >= ManilaTime.getNowDateTimeStr();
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

function getSlotOccurrenceId(slot) {
    return Number(slot?.occurrence_id || slot?.schedule_per_day_id || slot?.id || 0);
}

function isSlotOwnedByMe(slot) {
    return Number(slot?.instructor_id) === Number(state.currentUserId);
}

function getSlotRequestBadge(slot) {
    const spdId = getSlotOccurrenceId(slot);
    if (!spdId) return null;

    const sent = (state.sentRequests || []).find(
        (req) =>
            req.status === 'pending' &&
            (Number(req.source_schedule_per_day_id) === spdId ||
                Number(req.target_schedule_per_day_id) === spdId)
    );
    if (sent) {
        const labels = {
            request: 'REQ SENT',
            give: 'GIVE SENT',
            swap: 'SWAP SENT',
        };
        return {
            text: labels[sent.request_type] || 'PENDING',
            kind: 'sent',
        };
    }

    const incoming = (state.incomingRequests || []).find(
        (req) =>
            req.status === 'pending' &&
            (Number(req.source_schedule_per_day_id) === spdId ||
                Number(req.target_schedule_per_day_id) === spdId)
    );
    if (incoming) {
        const labels = {
            request: 'REQ IN',
            give: 'GIVE IN',
            swap: 'SWAP IN',
        };
        return {
            text: labels[incoming.request_type] || 'INCOMING',
            kind: 'incoming',
        };
    }

    return null;
}

function checkSwapPairOverlap(sourceSlot, targetSlot) {
    const srcDate = String(sourceSlot.schedule_date || '').slice(0, 10);
    const tgtDate = String(targetSlot.schedule_date || '').slice(0, 10);
    const srcSpd = getSlotOccurrenceId(sourceSlot);
    const tgtSpd = getSlotOccurrenceId(targetSlot);

    const normalizeTime = (t) => String(t || '00:00:00').slice(0, 8).padEnd(8, ':00');
    const overlaps = (aStart, aEnd, bStart, bEnd) =>
        normalizeTime(aStart) < normalizeTime(bEnd) && normalizeTime(aEnd) > normalizeTime(bStart);

    const myConflict = (state.allSchedulesFlat || []).some(
        (s) =>
            Number(s.instructor_id) === Number(sourceSlot.instructor_id) &&
            getSlotOccurrenceId(s) !== srcSpd &&
            String(s.schedule_date || '').slice(0, 10) === tgtDate &&
            overlaps(s.start_time, s.end_time, targetSlot.start_time, targetSlot.end_time)
    );

    const peerConflict = (state.allSchedulesFlat || []).some(
        (s) =>
            Number(s.instructor_id) === Number(targetSlot.instructor_id) &&
            getSlotOccurrenceId(s) !== tgtSpd &&
            String(s.schedule_date || '').slice(0, 10) === srcDate &&
            overlaps(s.start_time, s.end_time, sourceSlot.start_time, sourceSlot.end_time)
    );

    let reason = '';
    if (myConflict && peerConflict) {
        reason = 'Both instructors have overlapping classes at the swapped times';
    } else if (myConflict) {
        reason = 'You already have another class at the target date & time';
    } else if (peerConflict) {
        reason = 'Target instructor already has another class at your slot time';
    }

    return {
        myConflict,
        peerConflict,
        hasConflict: myConflict || peerConflict,
        reason,
    };
}

function findMyPendingRequestForSlot(slot, requestType) {
    const spdId = getSlotOccurrenceId(slot);
    if (!spdId) return null;
    return (state.sentRequests || []).find(
        (req) =>
            req.status === 'pending' &&
            req.request_type === requestType &&
            Number(req.source_schedule_per_day_id) === spdId &&
            Number(req.source_instructor_id) === Number(state.currentUserId)
    ) || null;
}

function findIncomingPendingRequestForSlot(slot) {
    const spdId = getSlotOccurrenceId(slot);
    if (!spdId) return null;
    return (state.incomingRequests || []).find(
        (req) =>
            req.status === 'pending' &&
            Number(req.target_instructor_id) === Number(state.currentUserId) &&
            (Number(req.source_schedule_per_day_id) === spdId ||
                Number(req.target_schedule_per_day_id) === spdId)
    ) || null;
}

function scheduleTimetableAndRequestsReload(delayMs = 150) {
    clearTimeout(reloadDebounceTimer);
    reloadDebounceTimer = setTimeout(async () => {
        if (!roomId || !state.weekStart) return;
        await Promise.all([loadTimetable(), loadScheduleChangeRequests()]);
    }, delayMs);
}

initProtectedPage('instructor', async (session) => {
    state.currentUserId = Number(session.user?.id || session.user?.userId || session.userId || session.id);
    $('timetablePageTitle').textContent = `${roomName} > Weekly Timetable`;
    bindEvents();

    if (!roomId) {
        window.location.href = 'InstructorRoom.html';
        return;
    }

    state.weekStart = getMondayOfDate(null);
    state.weekEnd = shiftDateDays(state.weekStart, 6);

    await loadDropdownData();
    await Promise.all([loadTimetable(), loadScheduleChangeRequests()]);
});

function bindEvents() {
    $('printTimetableBtn').onclick = () => {
        window.print();
    };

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

    $('addReservationBtn').onclick = () => {
        $('dialogTitle').textContent = `Create reservation — ${roomName}`;
        $('scheduleForm').reset();
        $('singleDateInput').value = state.weekStart || ManilaTime.getTodayStr();
        $('scheduleDialog').showModal();
    };

    $('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => $('scheduleDialog').close();
    $('scheduleForm').onsubmit = handleScheduleSubmit;

    $('closeSlotDetailBtn').onclick = $('closeSlotDetailFooterBtn').onclick = () =>
        $('slotDetailDialog').close();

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

    document.querySelectorAll('.req-tab-btn').forEach((btn) => {
        btn.onclick = () => {
            document.querySelectorAll('.req-tab-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            state.activeReqTab = btn.dataset.reqTab;
            renderRequestsList();
        };
    });

    $('refreshRequestsBtn').onclick = () => loadScheduleChangeRequests();

    $('closeChangeReqBtn').onclick = $('cancelChangeReqBtn').onclick = () =>
        $('changeRequestDialog').close();
    $('changeRequestForm').onsubmit = handleChangeRequestModalSubmit;

    $('closeSwapDialogBtn').onclick = $('closeSwapFooterBtn').onclick = () =>
        $('swapDialog').close();
    $('swapRoomFilter').onchange =
        $('swapInstructorFilter').onchange =
        $('swapDateFilter').onchange =
        $('swapTimeFilter').oninput =
        renderSwapCandidateCards;

    // Real-time SSE notification listener to sync timetable & schedule change requests
    window.addEventListener('notifications-updated', (event) => {
        const latest = event?.detail?.notifications?.[0];
        const notifType = String(latest?.type || '');

        if (
            !notifType ||
            notifType.startsWith('schedule_') ||
            notifType.startsWith('reservation_')
        ) {
            scheduleTimetableAndRequestsReload();
        }
    });
}

async function loadDropdownData() {
    try {
        const [subjRes, secRes, semRes, roomsRes, usersRes] = await Promise.all([
            api('/api/subjects?includeArchived=false'),
            api('/api/year-sections?includeArchived=false'),
            api('/api/semesters?includeArchived=false'),
            api('/api/rooms'),
            api('/api/users').catch(() => ({ data: [] })),
        ]);

        state.subjects = subjRes.data || [];
        $('subjectSelect').innerHTML =
            '<option value="">Select subject…</option>' +
            state.subjects
                .map((s) => `<option value="${s.id}">${escapeHtml(s.subject_code)}</option>`)
                .join('');

        state.sections = secRes.data || [];
        $('sectionSelect').innerHTML =
            '<option value="">Select year &amp; section…</option>' +
            state.sections
                .map((ys) => `<option value="${ys.id}">${escapeHtml(ys.section_name)}</option>`)
                .join('');

        state.rooms = (roomsRes.data || []).filter((r) => !r.is_archived);
        $('swapRoomFilter').innerHTML =
            '<option value="">All Rooms</option>' +
            state.rooms
                .map((r) => `<option value="${r.id}">${escapeHtml(r.room_name)}</option>`)
                .join('');

        const rawUsers = Array.isArray(usersRes.data) ? usersRes.data : [];
        state.instructors = rawUsers.filter(
            (u) => Number(u.id) !== Number(state.currentUserId) && u.status === 'active'
        );

        $('swapInstructorFilter').innerHTML =
            '<option value="">All Instructors</option>' +
            state.instructors
                .map((u) => {
                    const fullName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email;
                    return `<option value="${u.id}">${escapeHtml(fullName)}</option>`;
                })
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

        const [ttRes, roomSchedRes, allSchedRes] = await Promise.all([
            api(`/api/schedules/${roomId}/timetable?${query}`),
            api(`/api/schedules/roomsched/${roomId}`),
            api('/api/schedules/allSchedules').catch(() => ({ data: [] })),
        ]);

        const payload = ttRes.data || ttRes;

        state.timetable = filterSynchronousTimetable(payload.timetable || {});

        const rawRoomSchedules = roomSchedRes.data || roomSchedRes || [];
        state.roomSchedules = Array.isArray(rawRoomSchedules)
            ? rawRoomSchedules.filter((item) => !isAsynchronous(item))
            : [];

        const rawAll = allSchedRes.data || allSchedRes || [];
        state.allSchedulesFlat = Array.isArray(rawAll)
            ? rawAll.filter((item) => !isAsynchronous(item))
            : [];

        // Fallback instructor list from schedules if /api/users wasn't accessible to instructor
        if (!state.instructors.length && state.allSchedulesFlat.length) {
            const seen = new Map();
            state.allSchedulesFlat.forEach((s) => {
                const instId = Number(s.instructor_id);
                if (instId && instId !== Number(state.currentUserId) && !seen.has(instId)) {
                    seen.set(instId, {
                        id: instId,
                        first_name: s.first_name || '',
                        last_name: s.last_name || '',
                        full_name: s.instructor_name || `Instructor #${instId}`,
                    });
                }
            });
            state.instructors = [...seen.values()];
            $('swapInstructorFilter').innerHTML =
                '<option value="">All Instructors</option>' +
                state.instructors
                    .map((u) => {
                        const label = u.full_name || `${u.first_name || ''} ${u.last_name || ''}`.trim();
                        return `<option value="${u.id}">${escapeHtml(label)}</option>`;
                    })
                    .join('');
        }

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

async function loadScheduleChangeRequests() {
    try {
        const res = await api('/api/schedule-change-requests/my').catch(() =>
            api('/api/schedule-change-requests')
        );
        const payload = res.data || res || {};

        if (Array.isArray(payload.sent) || Array.isArray(payload.incoming)) {
            state.sentRequests = payload.sent || [];
            state.incomingRequests = payload.incoming || [];
            //state.historyRequests = Array.isArray(payload.history) ? payload.history : [];
        } else {
            const all = Array.isArray(payload) ? payload : [];
            state.sentRequests = all.filter(
                (r) => Number(r.source_instructor_id) === Number(state.currentUserId)
            );
            state.incomingRequests = all.filter(
                (r) => Number(r.target_instructor_id) === Number(state.currentUserId)
            );
        }

        $('sentCount').textContent = state.sentRequests.length;
        $('incomingCount').textContent = state.incomingRequests.length;
        renderRequestsList();

        if (state.weekStart) {
            renderCalendarGrid(state.weekStart);
        }
    } catch (_) {
        $('requestsListContainer').innerHTML =
            `<p style="color:#64748b;font-size:0.78rem;">No schedule change requests available yet.</p>`;
    }
}

function renderRequestsList() {
    const container = $('requestsListContainer');
    const list = state.activeReqTab === 'sent' ? state.sentRequests : state.incomingRequests;

    if (!list.length) {
        container.innerHTML = `<p style="color:#64748b;font-size:0.78rem;">No ${state.activeReqTab} schedule requests.</p>`;
        return;
    }

    container.innerHTML = list
        .map((req) => {
            const st = String(req.status || 'pending').toLowerCase();
            const typeLabel = String(req.request_type || 'request').toUpperCase();
            const sourceInfo = [
                req.source_date || req.schedule_date || '',
                req.source_start_time ? `${formatShortTime(req.source_start_time)} – ${formatShortTime(req.source_end_time)}` : '',
                req.source_room_name || '',
                req.source_subject_code || '',
                req.source_section_name || '',
            ]
                .filter(Boolean)
                .join(' • ');

            const peerName =
                state.activeReqTab === 'sent'
                    ? `Sent To: ${req.target_instructor_name || `#${req.target_instructor_id || '—'}`}`
                    : `From: ${req.source_instructor_name || `#${req.source_instructor_id}`}`;

            let actionsHtml = '';
            if (st === 'pending' && state.activeReqTab === 'sent') {
                actionsHtml = `
                            <button type="button" class="mainContentButton danger" data-cancel-req-id="${req.id}">
                                Cancel Request
                            </button>
                        `;
            } else if (st === 'pending' && state.activeReqTab === 'incoming') {
                actionsHtml = `
                            <button type="button" class="mainContentButton primary" data-approve-req-id="${req.id}" data-req-type="${req.request_type}">
                                Approve
                            </button>
                            <button type="button" class="mainContentButton danger" data-reject-req-id="${req.id}">
                                Decline
                            </button>
                        `;
            }

            return `
                        <div class="req-card">
                            <div>
                                <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                                    <strong>[${escapeHtml(typeLabel)}]</strong>
                                    <span class="status-pill status-${escapeHtml(st)}">${escapeHtml(st)}</span>
                                </div>
                                <div class="req-meta">${escapeHtml(peerName)}</div>
                                ${sourceInfo ? `<div class="req-meta">${escapeHtml(sourceInfo)}</div>` : ''}
                            </div>
                            <div class="req-actions">${actionsHtml}</div>
                        </div>
                    `;
        })
        .join('');

    container.querySelectorAll('button[data-cancel-req-id]').forEach((btn) => {
        btn.onclick = () => handleCancelChangeRequest(Number(btn.dataset.cancelReqId));
    });

    container.querySelectorAll('button[data-reject-req-id]').forEach((btn) => {
        btn.onclick = () => handleReviewChangeRequest(Number(btn.dataset.rejectReqId), 'rejected');
    });

    container.querySelectorAll('button[data-approve-req-id]').forEach((btn) => {
        btn.onclick = () => {
            const reqId = Number(btn.dataset.approveReqId);
            const reqType = btn.dataset.reqType;
            const reqObj = state.incomingRequests.find((r) => Number(r.id) === reqId);
            if (reqType === 'give') {
                openApproveGiveModal(reqObj);
            } else {
                handleReviewChangeRequest(reqId, 'approved');
            }
        };
    });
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

    html += `<div class="time-gutter" style="height: ${totalHeight}px;">`;
    for (let h = START_HOUR; h <= END_HOUR; h++) {
        const topPx = (h - START_HOUR) * HOUR_HEIGHT;
        html += `
                    <div class="time-slot-label" style="top: ${topPx}px;">
                        ${formatHourLabel(h)}
                    </div>
                `;
    }
    html += '</div>';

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
                const heightPx = Math.max(0, (clampedEnd - clampedStart) * HOUR_HEIGHT - 2);

                const subjectLabel = item.subject_code || 'Reserved';
                const sectionLabel = item.section_name ? ` (${item.section_name})` : '';
                const titleText = `${subjectLabel}${sectionLabel}`;
                const instructorText = item.instructor_name
                    ? formatInstructorShort(item.instructor_name)
                    : `${formatInstructorShort(item.first_name)} ${item.last_name || ''}`.trim();

                const owned = isSlotOwnedByMe(item);
                const reqBadge = getSlotRequestBadge(item);
                const badgeHtml = reqBadge
                    ? `<div><span class="block-req-badge ${escapeHtml(reqBadge.kind)}">${escapeHtml(reqBadge.text)}</span></div>`
                    : '';

                const borderStyle = reqBadge
                    ? reqBadge.kind === 'incoming'
                        ? 'border-left: 4px solid #2563eb;'
                        : 'border-left: 4px solid #eab308;'
                    : owned
                        ? 'border-left: 4px solid #16a34a;'
                        : '';

                return `
                            <div class="schedule-block"
                                data-day="${escapeHtml(dayName)}"
                                data-idx="${itemIdx}"
                                style="top: ${topPx}px; height: ${heightPx}px; ${borderStyle}"
                                title="${escapeHtml(titleText)} — ${escapeHtml(item.instructor_name || '')} (${formatShortTime(item.start_time)} - ${formatShortTime(item.end_time)})${reqBadge ? ` • ${reqBadge.text}` : ''}">
                                <div class="block-title">${escapeHtml(titleText)}</div>
                                <div class="block-instructor">${escapeHtml(instructorText)} ${item.last_name || ''}</div>
                                ${badgeHtml}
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

//     function renderSlotAuditSection(slot) {
//         const spdId = getSlotOccurrenceId(slot);
//         if (!spdId) return '';

//         const allKnown = [
//             ...(state.incomingRequests || []),
//             ...(state.sentRequests || []),
//             ...(state.historyRequests || []),
//         ];

//         const seenIds = new Set();

//         const matching = allKnown.filter((req) => {
//             if (seenIds.has(req.id)) return false;

//             const matchesSpd =
//                 Number(req.source_schedule_per_day_id) === spdId ||
//                 Number(req.target_schedule_per_day_id) === spdId;

//             if (!matchesSpd) return false;

//             seenIds.add(req.id);
//             return true;
//         });

//         if (!matching.length) {
//             return `
//         <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid #e2e8f0;font-size:0.75rem;color:#64748b;">
//             <strong>Schedule Change Audit:</strong>
//             No recorded request, give, or swap activity on this occurrence.
//         </div>
//     `;
//         }

//         const itemsHtml = matching
//             .slice(0, 5)
//             .map((req) => {
//                 const typeLabel = String(req.request_type || 'request').toUpperCase();
//                 const statusLabel = String(req.status || 'pending').toUpperCase();

//                 const initiator =
//                     req.source_instructor_name || `#${req.source_instructor_id}`;

//                 const target =
//                     req.target_instructor_name ||
//                     (req.target_instructor_id ? `#${req.target_instructor_id}` : '');

//                 const reviewerPart = req.reviewed_by_name
//                     ? ` • Reviewed by ${req.reviewed_by_name}${req.reviewed_at_manila ? ` (${req.reviewed_at_manila})` : ''}`
//                     : req.reviewed_at_manila
//                         ? ` • ${req.reviewed_at_manila}`
//                         : '';

//                 return `
//             <li style="margin-bottom:0.3rem;">
//                 <strong>[${escapeHtml(typeLabel)}]</strong>
//                 <span>${escapeHtml(statusLabel)}</span> —
//                 Initiated by <strong>${escapeHtml(initiator)}</strong>
//                 ${target ? ` → Target: <strong>${escapeHtml(target)}</strong>` : ''}
//                 ${escapeHtml(reviewerPart)}
//             </li>
//         `;
//             })
//             .join('');

//         return `
//     <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid #e2e8f0;font-size:0.75rem;color:#334155;">
//         <div style="margin-bottom:0.25rem;">
//             <strong>Schedule Change Audit:</strong>
//         </div>
//         <ul style="margin:0;padding-left:1.1rem;">
//             ${itemsHtml}
//         </ul>
//     </div>
// `;
//     }

function openSlotDetailModal(slot) {
    state.activeSlot = slot;
    const owned = isSlotOwnedByMe(slot);
    const dateDisplay = String(slot.schedule_date || slot.reservation_date || '').slice(0, 10);
    const instructorDisplay =
        slot.instructor_name || `${slot.first_name || ''} ${slot.last_name || ''}`.trim() || '-';

    $('slotDetailTitle').textContent = `${slot.subject_code || 'Schedule'} (${slot.section_name || ''})`;
    $('slotDetailBody').innerHTML = `
                <div><strong>Date:</strong> ${escapeHtml(dateDisplay)} (${escapeHtml(slot.day_of_week || '')})</div>
                <div><strong>Time:</strong> ${escapeHtml(formatShortTime(slot.start_time))} – ${escapeHtml(formatShortTime(slot.end_time))}</div>
                <div><strong>Instructor:</strong> ${escapeHtml(instructorDisplay)}</div>
                <div><strong>Delivery Mode:</strong> ${escapeHtml(slot.delivery_mode || 'synchronous')}</div>
            `;
    // $('slotDetailBody').innerHTML = `
    //     <div><strong>Date:</strong> ${escapeHtml(dateDisplay)} (${escapeHtml(slot.day_of_week || '')})</div>
    //     <div><strong>Time:</strong> ${escapeHtml(formatShortTime(slot.start_time))} – ${escapeHtml(formatShortTime(slot.end_time))}</div>
    //     <div><strong>Instructor:</strong> ${escapeHtml(instructorDisplay)}</div>
    //     <div><strong>Delivery Mode:</strong> ${escapeHtml(slot.delivery_mode || 'synchronous')}</div>

    //     ${renderSlotAuditSection(slot)}
    // `;

    const actionsContainer = $('slotDetailActions');
    const closeFooterBtn = $('closeSlotDetailFooterBtn');
    const deleteBtn = $('deleteOccurrenceBtn');

    actionsContainer.querySelectorAll('[data-dynamic-action="true"]').forEach((el) => el.remove());

    const isUpcoming = isSlotUpcomingInManila(dateDisplay, slot.start_time);
    deleteBtn.style.display = owned && isUpcoming ? 'inline-flex' : 'none';

    const addActionButton = (label, className, onClick) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mainContentButton ${className || ''}`.trim();
        btn.dataset.dynamicAction = 'true';
        btn.textContent = label;
        btn.onclick = onClick;
        actionsContainer.insertBefore(btn, closeFooterBtn);
    };

    if (isUpcoming) {
        if (!owned) {
            const pendingGet = findMyPendingRequestForSlot(slot, 'request');
            if (pendingGet) {
                addActionButton('Cancel Get Request', 'danger', async () => {
                    await handleCancelChangeRequest(pendingGet.id);
                    $('slotDetailDialog').close();
                });
            } else {
                addActionButton('Request This Schedule', 'primary', () => {
                    $('slotDetailDialog').close();
                    openGetScheduleModal(slot);
                });
            }

            const incomingOnSlot = findIncomingPendingRequestForSlot(slot);
            if (incomingOnSlot) {
                addActionButton('Approve', 'primary', async () => {
                    if (incomingOnSlot.request_type === 'give') {
                        $('slotDetailDialog').close();
                        openApproveGiveModal(incomingOnSlot);
                    } else {
                        await handleReviewChangeRequest(incomingOnSlot.id, 'approved');
                        $('slotDetailDialog').close();
                    }
                });
                addActionButton('Decline', 'danger', async () => {
                    await handleReviewChangeRequest(incomingOnSlot.id, 'rejected');
                    $('slotDetailDialog').close();
                });
            }
        } else {
            const pendingGive = findMyPendingRequestForSlot(slot, 'give');
            if (pendingGive) {
                addActionButton('Cancel Give Request', 'danger', async () => {
                    await handleCancelChangeRequest(pendingGive.id);
                    $('slotDetailDialog').close();
                });
            } else {
                addActionButton('Give Schedule', '', () => {
                    $('slotDetailDialog').close();
                    openGiveScheduleModal(slot);
                });
            }

            const pendingSwap = findMyPendingRequestForSlot(slot, 'swap');
            if (pendingSwap) {
                addActionButton('Cancel Swap Request', 'danger', async () => {
                    await handleCancelChangeRequest(pendingSwap.id);
                    $('slotDetailDialog').close();
                });
            } else {
                addActionButton('Swap Schedule', 'primary', () => {
                    $('slotDetailDialog').close();
                    openSwapModal(slot);
                });
            }
        }
    }

    $('slotDetailDialog').showModal();
}

function openGetScheduleModal(slot) {
    state.pendingModalContext = { mode: 'get', slot };
    $('changeRequestTitle').textContent = 'Request This Schedule';
    $('changeRequestSummary').innerHTML = `
                <div><strong>Target Slot:</strong> ${escapeHtml(slot.schedule_date || '')} (${escapeHtml(formatShortTime(slot.start_time))} – ${escapeHtml(formatShortTime(slot.end_time))})</div>
                <div><strong>Room:</strong> ${escapeHtml(roomName)} • <strong>Owner:</strong> ${escapeHtml(slot.instructor_name || '')}</div>
            `;
    $('changeRequestFields').innerHTML = `
                <label class="wide">Your Subject
                    <select id="reqSubjectSelect" required style="border:1px solid #dbe2eb;border-radius:8px;padding:0.625rem;font-size:0.75rem;background:white;">
                        <option value="">Select subject…</option>
                        ${state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.subject_code)} — ${escapeHtml(s.subject_description || '')}</option>`).join('')}
                    </select>
                </label>
                <label class="wide">Your Year &amp; Section
                    <select id="reqSectionSelect" required style="border:1px solid #dbe2eb;border-radius:8px;padding:0.625rem;font-size:0.75rem;background:white;">
                        <option value="">Select year &amp; section…</option>
                        ${state.sections.map((ys) => `<option value="${ys.id}">${escapeHtml(ys.section_name)}</option>`).join('')}
                    </select>
                </label>
            `;
    $('submitChangeReqBtn').textContent = 'Send Request';
    $('changeRequestDialog').showModal();
}

function openGiveScheduleModal(slot) {
    state.pendingModalContext = { mode: 'give', slot };
    $('changeRequestTitle').textContent = 'Give Owned Schedule';
    $('changeRequestSummary').innerHTML = `
                <div><strong>Owned Slot:</strong> ${escapeHtml(slot.schedule_date || '')} (${escapeHtml(formatShortTime(slot.start_time))} – ${escapeHtml(formatShortTime(slot.end_time))})</div>
                <div><strong>Room:</strong> ${escapeHtml(roomName)} • <strong>Current Class:</strong> ${escapeHtml(slot.subject_code || '')} (${escapeHtml(slot.section_name || '')})</div>
            `;
    $('changeRequestFields').innerHTML = `
                <label class="wide">Recipient Instructor
                    <select id="giveTargetInstructorSelect" required style="border:1px solid #dbe2eb;border-radius:8px;padding:0.625rem;font-size:0.75rem;background:white;">
                        <option value="">Select instructor…</option>
                        ${state.instructors
            .map((u) => {
                const label = u.full_name || `${u.first_name || ''} ${u.last_name || ''}`.trim();
                return `<option value="${u.id}">${escapeHtml(label)}</option>`;
            })
            .join('')}
                    </select>
                </label>
            `;
    $('submitChangeReqBtn').textContent = 'Send Give Request';
    $('changeRequestDialog').showModal();
}

function openApproveGiveModal(reqObj) {
    state.pendingModalContext = { mode: 'approve_give', request: reqObj };
    $('changeRequestTitle').textContent = 'Accept & Approve Given Schedule';
    $('changeRequestSummary').innerHTML = `
                <div><strong>From Instructor:</strong> ${escapeHtml(reqObj.source_instructor_name || `#${reqObj.source_instructor_id}`)}</div>
                <div><strong>Slot:</strong> ${escapeHtml(reqObj.source_date || reqObj.schedule_date || '')} (${escapeHtml(formatShortTime(reqObj.source_start_time))} – ${escapeHtml(formatShortTime(reqObj.source_end_time))})</div>
            `;
    $('changeRequestFields').innerHTML = `
                <label class="wide">Subject to Use for This Schedule
                    <select id="approveGiveSubjectSelect" required style="border:1px solid #dbe2eb;border-radius:8px;padding:0.625rem;font-size:0.75rem;background:white;">
                        <option value="">Select subject…</option>
                        ${state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.subject_code)} — ${escapeHtml(s.subject_description || '')}</option>`).join('')}
                    </select>
                </label>
                <label class="wide">Year &amp; Section to Use for This Schedule
                    <select id="approveGiveSectionSelect" required style="border:1px solid #dbe2eb;border-radius:8px;padding:0.625rem;font-size:0.75rem;background:white;">
                        <option value="">Select year &amp; section…</option>
                        ${state.sections.map((ys) => `<option value="${ys.id}">${escapeHtml(ys.section_name)}</option>`).join('')}
                    </select>
                </label>
            `;
    $('submitChangeReqBtn').textContent = 'Approve & Assign';
    $('changeRequestDialog').showModal();
}

async function handleChangeRequestModalSubmit(e) {
    e.preventDefault();
    const ctx = state.pendingModalContext;
    if (!ctx) return;

    const btn = $('submitChangeReqBtn');
    btn.disabled = true;

    try {
        if (ctx.mode === 'get') {
            const subjectId = Number($('reqSubjectSelect').value);
            const sectionId = Number($('reqSectionSelect').value);
            if (!subjectId || !sectionId) {
                toast('Please select both subject and section.', true);
                return;
            }

            await api('/api/schedule-change-requests', {
                method: 'POST',
                body: JSON.stringify({
                    request_type: 'request',
                    source_schedule_per_day_id: getSlotOccurrenceId(ctx.slot),
                    target_instructor_id: Number(ctx.slot.instructor_id),
                    target_subject_id: subjectId,
                    target_section_id: sectionId,
                }),
            });
            toast('Schedule request sent.');
        } else if (ctx.mode === 'give') {
            const targetInstructorId = Number($('giveTargetInstructorSelect').value);
            if (!targetInstructorId) {
                toast('Please select an instructor.', true);
                return;
            }

            await api('/api/schedule-change-requests', {
                method: 'POST',
                body: JSON.stringify({
                    request_type: 'give',
                    source_schedule_per_day_id: getSlotOccurrenceId(ctx.slot),
                    target_instructor_id: targetInstructorId,
                }),
            });
            toast('Give schedule request sent.');
        } else if (ctx.mode === 'approve_give') {
            const subjectId = Number($('approveGiveSubjectSelect').value);
            const sectionId = Number($('approveGiveSectionSelect').value);
            if (!subjectId || !sectionId) {
                toast('Please select your subject and section.', true);
                return;
            }

            await api(`/api/schedule-change-requests/${ctx.request.id}/review`, {
                method: 'PATCH',
                body: JSON.stringify({
                    status: 'approved',
                    target_subject_id: subjectId,
                    target_section_id: sectionId,
                }),
            });
            toast('Given schedule approved.');
        }

        $('changeRequestDialog').close();
        await Promise.all([loadTimetable(), loadScheduleChangeRequests()]);
    } catch (err) {
        toast(err.message || 'Action failed.', true);
    } finally {
        btn.disabled = false;
    }
}

function openSwapModal(sourceSlot) {
    state.pendingModalContext = { mode: 'swap', sourceSlot };

    $('swapSourceDetails').innerHTML = `
                <div><strong>Your Owned Slot:</strong> ${escapeHtml(sourceSlot.schedule_date || '')} (${escapeHtml(formatShortTime(sourceSlot.start_time))} – ${escapeHtml(formatShortTime(sourceSlot.end_time))})</div>
                <div><strong>Room:</strong> ${escapeHtml(roomName)} • <strong>Subject &amp; Section:</strong> ${escapeHtml(sourceSlot.subject_code || '')} (${escapeHtml(sourceSlot.section_name || '')})</div>
            `;

    $('swapRoomFilter').value = '';
    $('swapInstructorFilter').value = '';
    $('swapDateFilter').value = '';
    $('swapTimeFilter').value = '';

    renderSwapCandidateCards();
    $('swapDialog').showModal();
}

function renderSwapCandidateCards() {
    const grid = $('swapCandidatesGrid');
    const ctx = state.pendingModalContext;
    if (!ctx || ctx.mode !== 'swap') return;

    const sourceSpdId = getSlotOccurrenceId(ctx.sourceSlot);
    const roomFilterVal = $('swapRoomFilter').value;
    const instFilterVal = $('swapInstructorFilter').value;
    const dateFilterVal = $('swapDateFilter').value;
    const timeFilterVal = $('swapTimeFilter').value;

    const candidates = (state.allSchedulesFlat || []).filter((item) => {
        const candSpdId = getSlotOccurrenceId(item);
        if (!candSpdId || candSpdId === sourceSpdId) return false;
        if (Number(item.instructor_id) === Number(state.currentUserId)) return false;

        const itemDate = String(item.schedule_date || '').slice(0, 10);
        if (!isSlotUpcomingInManila(itemDate, item.start_time)) return false;

        if (roomFilterVal && Number(item.room_id) !== Number(roomFilterVal)) return false;
        if (instFilterVal && Number(item.instructor_id) !== Number(instFilterVal)) return false;
        if (dateFilterVal && itemDate !== dateFilterVal) return false;
        if (timeFilterVal && String(item.start_time || '').slice(0, 5) < timeFilterVal) return false;

        return true;
    });

    if (!candidates.length) {
        grid.innerHTML = `<p style="color:#64748b;font-size:0.78rem;">No upcoming matching schedule slots found for swap.</p>`;
        return;
    }

    grid.innerHTML = candidates
        .map((cand) => {
            const spdId = getSlotOccurrenceId(cand);
            const instLabel =
                cand.instructor_name || `${cand.first_name || ''} ${cand.last_name || ''}`.trim() || 'Instructor';
            const itemDate = String(cand.schedule_date || '').slice(0, 10);
            const overlapInfo = checkSwapPairOverlap(ctx.sourceSlot, cand);

            return `
                        <div class="swap-slot-card${overlapInfo.hasConflict ? ' has-conflict' : ''}">
                            <div>
                                <div><strong>${escapeHtml(cand.subject_code || 'Class')}</strong> (${escapeHtml(cand.section_name || '')})</div>
                                <div class="req-meta">Instructor: ${escapeHtml(instLabel)}</div>
                                <div class="req-meta">Room: ${escapeHtml(cand.room_name || `#${cand.room_id}`)}</div>
                                <div class="req-meta">Date: ${escapeHtml(itemDate)}</div>
                                <div class="req-meta">Time: ${escapeHtml(formatShortTime(cand.start_time))} – ${escapeHtml(formatShortTime(cand.end_time))}</div>
                                ${overlapInfo.hasConflict ? `<div class="swap-conflict-badge"><i class="fas fa-exclamation-triangle"></i> ${escapeHtml(overlapInfo.reason)}</div>` : ''}
                            </div>
                            <button type="button"
                                class="mainContentButton ${overlapInfo.hasConflict ? '' : 'primary'}"
                                data-swap-target-spd="${spdId}"
                                data-swap-target-inst="${cand.instructor_id}"
                                ${overlapInfo.hasConflict ? 'disabled title="Time conflict with existing schedule"' : ''}>
                                ${overlapInfo.hasConflict ? 'Time Conflict' : 'Swap With This Schedule'}
                            </button>
                        </div>
                    `;
        })
        .join('');

    grid.querySelectorAll('button[data-swap-target-spd]:not([disabled])').forEach((btn) => {
        btn.onclick = async () => {
            const targetSpdId = Number(btn.dataset.swapTargetSpd);
            const targetInstructorId = Number(btn.dataset.swapTargetInst);
            btn.disabled = true;
            try {
                await api('/api/schedule-change-requests', {
                    method: 'POST',
                    body: JSON.stringify({
                        request_type: 'swap',
                        source_schedule_per_day_id: sourceSpdId,
                        target_schedule_per_day_id: targetSpdId,
                        target_instructor_id: targetInstructorId,
                    }),
                });
                toast('Swap request submitted.');
                $('swapDialog').close();
                await Promise.all([loadTimetable(), loadScheduleChangeRequests()]);
            } catch (err) {
                toast(err.message || 'Failed to submit swap request.', true);
                btn.disabled = false;
            }
        };
    });
}

async function handleCancelChangeRequest(requestId) {
    try {
        await api(`/api/schedule-change-requests/${requestId}/cancel`, { method: 'PATCH' });
        toast('Schedule change request cancelled.');
        await loadScheduleChangeRequests();
    } catch (err) {
        toast(err.message || 'Failed to cancel request.', true);
    }
}

async function handleReviewChangeRequest(requestId, status) {
    try {
        await api(`/api/schedule-change-requests/${requestId}/review`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        });
        toast(status === 'approved' ? 'Request approved.' : 'Request declined.');
        await Promise.all([loadTimetable(), loadScheduleChangeRequests()]);
    } catch (err) {
        toast(err.message || 'Failed to update request.', true);
    }
}

async function handleScheduleSubmit(e) {
    e.preventDefault();

    if (!state.activeSemesterId) {
        toast('No active semester found.', true);
        return;
    }
    const subjectId = Number($('subjectSelect').value);
    const sectionId = Number($('sectionSelect').value);
    const reservationDate = $('singleDateInput').value;
    const startTime = $('startTime').value;
    const endTime = $('endTime').value;

    if (startTime >= endTime) {
        toast('End time must be later than start time.', true);
        return;
    }
    const payload = {
        semester_id: Number(state.activeSemesterId),
        room_id: Number(roomId),
        instructor_id: Number(state.currentUserId),
        subject_id: subjectId,
        section_id: sectionId,
        reservation_date: reservationDate,
        start_time: startTime,
        end_time: endTime,
    };
    const btn = $('saveReservationBtn');
    btn.disabled = true;
    try {
        await api('/api/room-reservations', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        toast('Room reservation submitted for approval.');
        $('scheduleDialog').close();
        await loadTimetable();
    } catch (err) {
        toast(err.message || 'Failed to save schedule', true);
    } finally {
        btn.disabled = false;
    }
}