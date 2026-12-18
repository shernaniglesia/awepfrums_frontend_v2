const state = {
    rooms: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    status: '',
    includeArchived: false,
    pendingAction: null
};

let activeSemester = null;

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

initProtectedPage('admin', (session) => {
    loadRooms();
});

// --- FETCH & RENDER ---
async function loadRooms() {
    try {
        const semRes = await api('/api/semesters/active');
        activeSemester = semRes.data || null;

        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            includeArchived: state.includeArchived,
            ...(state.search && { search: state.search }),
            ...(state.status && { status: state.status }),
        });

        const res = await api(`/api/rooms?${queryParams.toString()}`);
        state.rooms = res.data || [];
        state.total = res.total ?? state.rooms.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load rooms', true);
        $('roomsTableBody').innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--danger);">Error loading rooms.</td></tr>`;
    }
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} room(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function renderTable() {
    const tbody = $('roomsTableBody');

    if (state.rooms.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No rooms match your filter criteria.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.rooms.map(room => {
        const isArchived = Boolean(room.is_archived);
        const statusBadgeClass = room.status === 'available' ? 'active' : (room.status === 'maintenance' ? 'restricted' : 'archived');
        const createdDate = room.created_at ? new Date(room.created_at).toLocaleDateString() : '-';

        const archiveBtn = isArchived
            ? `<button class="mainContentButton primary" data-action="unarchive" data-id="${room.id}">Unarchive</button>`
            : `<button class="mainContentButton danger" data-action="archive" data-id="${room.id}">Archive</button>`;

        const encodedName = encodeURIComponent(room.room_name);
        let dataToPass = `roomId=${room.id}&roomName=${encodedName}`;
        if (activeSemester && typeof activeSemester === 'object' && !Array.isArray(activeSemester)) {
            Object.keys(activeSemester).forEach(key => {
                dataToPass += `&${encodeURIComponent(key)}=${encodeURIComponent(activeSemester[key])}`;
            });
        }

        return `
            <tr>
                <td><strong>${room.room_name}</strong></td>
                <td><span class="status ${statusBadgeClass}">${room.status.toUpperCase()}</span></td>
                <td>
                    ${isArchived
                ? '<span class="status archived">ARCHIVED</span>'
                : '<span class="status active">ACTIVE</span>'}
                </td>
                <td>${createdDate}</td>
                <td>
                    <div class="actions">
                        <button class="mainContentButton" data-action="edit" data-id="${room.id}">Edit</button>
                        ${archiveBtn}
                        <button class="mainContentButton" onclick="window.location.href='AdminManageRoomTimetable.html?${dataToPass}'">Open</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// --- FILTER LISTENERS ---
$('searchInput').oninput = e => {
    state.search = e.target.value.trim();
    state.page = 1;
    loadRooms();
};

$('statusFilter').onchange = e => {
    state.status = e.target.value;
    state.page = 1;
    loadRooms();
};

$('showArchivedCheck').onchange = e => {
    state.includeArchived = e.target.checked;
    state.page = 1;
    loadRooms();
};

$('resetFiltersBtn').onclick = () => {
    state.search = '';
    state.status = '';
    state.includeArchived = false;
    state.page = 1;
    $('searchInput').value = '';
    $('statusFilter').value = '';
    $('showArchivedCheck').checked = false;
    loadRooms();
};

$('prevPageBtn').onclick = () => {
    if (state.page > 1) {
        state.page--;
        loadRooms();
    }
};

$('nextPageBtn').onclick = () => {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page < totalPages) {
        state.page++;
        loadRooms();
    }
};

$('pageSize').onchange = e => {
    state.limit = parseInt(e.target.value, 10) || 10;
    state.page = 1;
    loadRooms();
};

// --- DIALOG HANDLERS ---
const roomDialog = $('roomDialog');
const confirmDialog = $('confirmDialog');

$('addRoomBtn').onclick = () => {
    $('dialogTitle').textContent = 'Add Room';
    $('roomId').value = '';
    $('roomForm').reset();
    $('roomStatus').value = 'available';
    roomDialog.showModal();
};

$('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => roomDialog.close();

function openEditRoomDialog(room) {
    $('dialogTitle').textContent = 'Edit Room';
    $('roomId').value = room.id;
    $('roomName').value = room.room_name;
    $('roomStatus').value = room.status;
    roomDialog.showModal();
}

$('roomForm').onsubmit = async e => {
    e.preventDefault();
    const id = $('roomId').value;
    const isEdit = Boolean(id);
    const saveBtn = $('saveRoomBtn');

    const payload = {
        room_name: $('roomName').value.trim(),
        status: $('roomStatus').value
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
        if (isEdit) {
            await api(`/api/rooms/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            toast('Room updated successfully');
        } else {
            await api('/api/rooms', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            toast('Room created successfully');
        }
        roomDialog.close();
        loadRooms();
    } catch (err) {
        toast(err.message || 'Failed to save room', true);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Room';
    }
};

// --- TABLE ROW ACTIONS & ARCHIVE CONFIRMATION ---
$('roomsTableBody').onclick = e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const room = state.rooms.find(r => String(r.id) === btn.dataset.id);
    if (!room) return;

    if (btn.dataset.action === 'edit') {
        openEditRoomDialog(room);
    } else {
        openConfirmDialog(btn.dataset.action, room);
    }
};

function openConfirmDialog(action, room) {
    state.pendingAction = { action, room };
    const isArchive = action === 'archive';

    $('confirmTitle').textContent = isArchive ? 'Archive Room' : 'Unarchive Room';
    $('confirmMessage').textContent = isArchive
        ? `Are you sure you want to archive "${room.room_name}"? It will be hidden from active schedule assignments.`
        : `Restore "${room.room_name}" back to active rooms?`;

    $('confirmProceedBtn').className = isArchive ? 'danger mainContentButton' : 'primary mainContentButton';
    $('confirmProceedBtn').textContent = isArchive ? 'Archive' : 'Unarchive';

    confirmDialog.showModal();
}

$('closeConfirmBtn').onclick = $('confirmCancelBtn').onclick = () => confirmDialog.close();

$('confirmProceedBtn').onclick = async () => {
    if (!state.pendingAction) return;
    const { action, room } = state.pendingAction;
    const isArchived = action === 'archive';

    try {
        await api(`/api/rooms/${room.id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_archived: isArchived })
        });
        toast(isArchived ? 'Room archived' : 'Room unarchived');
        confirmDialog.close();
        loadRooms();
    } catch (err) {
        toast(err.message || 'Failed to update room status', true);
    }
};