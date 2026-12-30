const MIN_TIME = '07:30';
const MAX_TIME = '17:00';
const WINDOW_START_MIN = 7 * 60 + 30; // 07:30 -> 450
const WINDOW_END_MIN = 17 * 60;       // 17:00 -> 1020
const WINDOW_SPAN_MIN = WINDOW_END_MIN - WINDOW_START_MIN; // 570 mins

const state = {
    equipments: [],
    categories: [],
    filtered: [],
    page: 1,
    limit: 10,
    total: 0,
    selectedEquipment: null,
    bookedSlots: [],
    todayManila: null,
    search: '',
    category: '',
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

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function toMinutes(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return null;
    const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
    return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
}

function formatMinutesToHHMM(totalMins) {
    const clamped = Math.max(WINDOW_START_MIN, Math.min(WINDOW_END_MIN, totalMins));
    const h = String(Math.floor(clamped / 60)).padStart(2, '0');
    const m = String(clamped % 60).padStart(2, '0');
    return `${h}:${m}`;
}

function formatSlot12(hhmm) {
    const [hStr, mStr] = String(hhmm).slice(0, 5).split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${ampm}`;
}

function clampPercent(mins) {
    const clamped = Math.max(WINDOW_START_MIN, Math.min(WINDOW_END_MIN, mins));
    return ((clamped - WINDOW_START_MIN) / WINDOW_SPAN_MIN) * 100;
}

function renderStatusChip(status) {
    const st = String(status || 'available').toLowerCase();
    const styles = {
        available: 'background:#dcfce7;color:#166534;border:1px solid #bbf7d0;',
        in_use: 'background:#fef3c7;color:#92400e;border:1px solid #fde68a;',
        maintenance: 'background:#fee2e2;color:#991b1b;border:1px solid #fecaca;',
        unavailable: 'background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;',
    };
    return `<span class="chip" style="${styles[st] || styles.unavailable}font-weight:700;text-transform:uppercase;">${escapeHtml(st.replace('_', ' '))}</span>`;
}

function renderSlotTimeline() {
    const track = $('slotTrack');
    if (!track) return;

    let html = '';

    for (const slot of state.bookedSlots || []) {
        const sMin = toMinutes(slot.start_time);
        const eMin = toMinutes(slot.end_time);
        if (sMin === null || eMin === null || eMin <= sMin) continue;

        const leftPct = clampPercent(sMin);
        const rightPct = clampPercent(eMin);
        const widthPct = Math.max(0.5, rightPct - leftPct);

        html += `<div class="slot-booked-block" style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;" title="Booked: ${escapeHtml(formatSlot12(slot.start_time))} – ${escapeHtml(formatSlot12(slot.end_time))}"></div>`;
    }

    const selStart = toMinutes($('startTimeInput')?.value);
    const selEnd = toMinutes($('endTimeInput')?.value);
    if (selStart !== null && selEnd !== null && selEnd > selStart) {
        const leftPct = clampPercent(selStart);
        const rightPct = clampPercent(selEnd);
        const widthPct = Math.max(0.5, rightPct - leftPct);

        html += `<div class="slot-selected-block" style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%;" title="Selected: ${escapeHtml(formatSlot12($('startTimeInput').value))} – ${escapeHtml(formatSlot12($('endTimeInput').value))}"></div>`;
    }

    track.innerHTML = html;
}

function evaluateTimeOverlapWarning() {
    const warnEl = $('slotWarningBox');
    const startVal = $('startTimeInput').value;
    const endVal = $('endTimeInput').value;
    const startMin = toMinutes(startVal);
    const endMin = toMinutes(endVal);
    const { minutesOfDay } = ManilaTime.getNowParts();

    if (startMin === null || endMin === null) {
        warnEl.style.display = 'none';
        renderSlotTimeline();
        return false;
    }

    if (startVal < MIN_TIME || endVal > MAX_TIME) {
        warnEl.style.display = 'block';
        warnEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> Time must be within <strong>7:30 AM – 5:00 PM</strong>.`;
        renderSlotTimeline();
        return true;
    }

    if (endMin <= startMin) {
        warnEl.style.display = 'block';
        warnEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> End time must be later than start time.`;
        renderSlotTimeline();
        return true;
    }

    if (endMin <= minutesOfDay) {
        warnEl.style.display = 'block';
        warnEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> Selected end time has already passed today in Asia/Manila.`;
        renderSlotTimeline();
        return true;
    }

    const overlaps = state.bookedSlots.filter((slot) => {
        const sStart = toMinutes(slot.start_time);
        const sEnd = toMinutes(slot.end_time);
        if (sStart === null || sEnd === null) return false;
        return startMin < sEnd && endMin > sStart;
    });

    if (overlaps.length > 0) {
        const conflictText = overlaps
            .map((o) => `${formatSlot12(o.start_time)} – ${formatSlot12(o.end_time)}`)
            .join(', ');
        warnEl.style.display = 'block';
        warnEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> <strong>Overlapping time slot:</strong> This equipment is already reserved during <strong>${escapeHtml(conflictText)}</strong>.`;
        renderSlotTimeline();
        return true;
    }

    warnEl.style.display = 'none';
    renderSlotTimeline();
    return false;
}

async function fetchBookedSlotsForModal(equipmentId, dateStr) {
    state.bookedSlots = [];
    $('bookedSlotsHint').textContent = 'Checking existing reservations for today…';
    $('slotWarningBox').style.display = 'none';

    try {
        const query = new URLSearchParams({ equipmentId: String(equipmentId), date: dateStr }).toString();
        const res = await api(`/api/equipment-reservations/availability?${query}`);
        const slots = Array.isArray(res.data) ? res.data : [];
        state.bookedSlots = slots;

        if (slots.length === 0) {
            $('bookedSlotsHint').textContent = 'No conflicting reservations found for today (7:30 AM – 5:00 PM).';
        } else {
            const formatted = slots
                .map((s) => `${formatSlot12(s.start_time)} – ${formatSlot12(s.end_time)} (${s.status.replace('_', ' ')})`)
                .join(', ');
            $('bookedSlotsHint').innerHTML = `<strong>Already booked today:</strong> ${escapeHtml(formatted)}`;
        }
    } catch (_) {
        $('bookedSlotsHint').textContent = 'Could not pre-check existing slots.';
    }

    evaluateTimeOverlapWarning();
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} item(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function renderGrid() {
    const grid = $('equipmentGrid');

    if (!state.filtered.length) {
        grid.innerHTML = `<p style="padding:1rem;color:#64748b;">No equipment matches your filter.</p>`;
        return;
    }

    const { minutesOfDay: currentTime } = ManilaTime.getNowParts();
    const isWithinWorkingHours =
        currentTime >= WINDOW_START_MIN && currentTime < WINDOW_END_MIN;

    grid.innerHTML = state.filtered
        .map((eq) => {
            const isReservable =
                !eq.is_archived &&
                eq.status !== 'maintenance' &&
                eq.status !== 'unavailable' &&
                isWithinWorkingHours;

            return `
                <div class="equip-card">
                    <div>
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
                            <h3 class="equip-title">${escapeHtml(eq.name)}</h3>
                            ${renderStatusChip(eq.status)}
                        </div>
                        <div class="equip-meta">
                            Category: ${escapeHtml(eq.category || 'General')}
                        </div>
                    </div>

                    <button type="button"
                        class="mainContentButton ${isReservable ? 'primary' : ''}"
                        ${isReservable ? `data-equip-id="${eq.id}"` : 'disabled'}>
                        ${!isWithinWorkingHours
                    ? 'Outside Reservation Hours'
                    : isReservable
                        ? 'Reserve Today'
                        : 'Unavailable'
                }
                    </button>
                </div>
            `;
        })
        .join('');
}

async function openReserveModal(equip) {
    state.selectedEquipment = equip;
    const { dateStr, minutesOfDay } = ManilaTime.getNowParts();
    state.todayManila = dateStr;

    const defaultStartMin = Math.max(WINDOW_START_MIN, Math.min(WINDOW_END_MIN - 60, minutesOfDay));
    const defaultEndMin = Math.min(WINDOW_END_MIN, defaultStartMin + 60);

    $('reserveModalTitle').textContent = `Reserve — ${equip.name}`;
    $('selectedEquipName').value = `${equip.name} (${equip.category || 'General'})`;
    $('reservationDateInput').value = state.todayManila;
    $('reservationDateInput').min = state.todayManila;
    $('reservationDateInput').max = state.todayManila;
    $('startTimeInput').value = formatMinutesToHHMM(defaultStartMin);
    $('endTimeInput').value = formatMinutesToHHMM(defaultEndMin);
    $('purposeInput').value = '';
    $('reserveEquipmentDialog').showModal();

    await fetchBookedSlotsForModal(equip.id, state.todayManila);
}

async function handleReserveSubmit(e) {
    e.preventDefault();
    if (!state.selectedEquipment) return;

    const { dateStr: todayStr, minutesOfDay } = ManilaTime.getNowParts();
    const reservationDate = $('reservationDateInput').value;
    const startTime = $('startTimeInput').value;
    const endTime = $('endTimeInput').value;
    const purpose = $('purposeInput').value.trim() || null;

    if (reservationDate !== todayStr) {
        toast(`Reservations can only be made for today (${todayStr}).`, true);
        return;
    }

    if (!startTime || !endTime || startTime < MIN_TIME || endTime > MAX_TIME || endTime <= startTime) {
        toast('Time must be between 7:30 AM and 5:00 PM, with end time after start time.', true);
        return;
    }

    if (toMinutes(endTime) <= minutesOfDay) {
        toast('Selected end time has already passed today in Asia/Manila.', true);
        return;
    }

    if (evaluateTimeOverlapWarning()) {
        toast('Please resolve the time slot conflict before submitting.', true);
        return;
    }

    const btn = $('submitReserveBtn');
    btn.disabled = true;

    try {
        await api('/api/equipment-reservations', {
            method: 'POST',
            body: JSON.stringify({
                equipment_id: Number(state.selectedEquipment.id),
                reservation_date: todayStr,
                start_time: startTime,
                end_time: endTime,
                purpose,
            }),
        });
        toast('Equipment reserved for today.');
        $('reserveEquipmentDialog').close();
        await loadEquipment();
    } catch (err) {
        toast(err.message || 'Failed to reserve equipment.', true);
    } finally {
        btn.disabled = false;
    }
}

async function loadEquipment() {
    try {
        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            includeArchived: 'false',
            ...(state.search && { search: state.search }),
            ...(state.category && { category: state.category }),
        });

        const [res, allCatRes] = await Promise.all([
            api(`/api/equipments?${queryParams.toString()}`),
            api('/api/equipments?includeArchived=false&page=1&limit=1000'),
        ]);

        const list = Array.isArray(res.data) ? res.data : Array.isArray(res) ? res : [];
        const activeList = list.filter((eq) => !eq.is_archived);

        const allCatList = Array.isArray(allCatRes.data) ? allCatRes.data : activeList;
        state.categories = [...new Set(allCatList.filter((e) => !e.is_archived).map((e) => e.category).filter(Boolean))].sort();

        const currentCat = state.category || $('categoryFilter').value;
        $('categoryFilter').innerHTML =
            '<option value="">All Categories</option>' +
            state.categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (state.categories.includes(currentCat)) {
            $('categoryFilter').value = currentCat;
        }

        // If backend returns paginated { data, total }, use server slice; otherwise slice locally
        if (typeof res.total === 'number') {
            state.equipments = activeList;
            state.filtered = activeList;
            state.total = res.total;
        } else {
            const q = state.search.toLowerCase();
            const cat = state.category;
            const filteredAll = activeList.filter((eq) => {
                if (cat && eq.category !== cat) return false;
                if (q) {
                    const hay = `${eq.name || ''} ${eq.category || ''}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });
            state.total = filteredAll.length;
            const startIdx = (state.page - 1) * state.limit;
            state.filtered = filteredAll.slice(startIdx, startIdx + state.limit);
            state.equipments = filteredAll;
        }

        renderGrid();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load equipment.', true);
    }
}

initProtectedPage('instructor', async () => {
    state.todayManila = ManilaTime.getTodayStr();

    $('searchInput').oninput = (e) => {
        state.search = e.target.value.trim();
        state.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => loadEquipment(), 200);
    };

    $('categoryFilter').onchange = (e) => {
        state.category = e.target.value;
        state.page = 1;
        loadEquipment();
    };

    $('resetBtn').onclick = () => {
        state.search = '';
        state.category = '';
        state.page = 1;
        $('searchInput').value = '';
        $('categoryFilter').value = '';
        loadEquipment();
    };

    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            loadEquipment();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            loadEquipment();
        }
    };

    $('pageSize').onchange = (e) => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadEquipment();
    };

    $('equipmentGrid').onclick = (e) => {
        const btn = e.target.closest('button[data-equip-id]');
        if (!btn) return;
        const eq = state.equipments.find((item) => Number(item.id) === Number(btn.dataset.equipId));
        if (eq) openReserveModal(eq);
    };

    $('startTimeInput').oninput = evaluateTimeOverlapWarning;
    $('endTimeInput').oninput = evaluateTimeOverlapWarning;

    $('closeReserveDialogBtn').onclick = $('cancelReserveDialogBtn').onclick = () =>
        $('reserveEquipmentDialog').close();
    $('reserveEquipmentForm').onsubmit = handleReserveSubmit;

    await loadEquipment();
});