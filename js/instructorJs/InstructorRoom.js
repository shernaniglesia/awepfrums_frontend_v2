const viewRoomState = {
    rooms: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    status: '',
    selectedRoom: null,
};

let activeSemester = null;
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

function roomStatusBadge(status) {
    const s = String(status || '').toLowerCase();
    const cls = s === 'available' ? 'active' : s === 'maintenance' ? 'restricted' : 'archived';
    return `<span class="status ${cls}">${s.toUpperCase()}</span>`;
}

async function loadRooms() {
    try {
        const semRes = await api('/api/semesters/active');
        activeSemester = semRes.data || null;

        const queryParams = new URLSearchParams({
            page: viewRoomState.page,
            limit: viewRoomState.limit,
            includeArchived: 'false',
            ...(viewRoomState.search && { search: viewRoomState.search }),
            ...(viewRoomState.status && { status: viewRoomState.status }),
        });

        const res = await api(`/api/rooms?${queryParams.toString()}`);
        const list = Array.isArray(res) ? res : res?.data || res?.rooms || [];
        viewRoomState.rooms = list.filter((r) => !r.is_archived);
        viewRoomState.total = res?.total ?? viewRoomState.rooms.length;

        renderRooms();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load rooms.', true);
        $('roomsGrid').innerHTML = `<p style="color:var(--danger);">Failed to load rooms.</p>`;
    }
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(viewRoomState.total / viewRoomState.limit));
    if (viewRoomState.page > totalPages) {
        viewRoomState.page = totalPages;
    }

    const start = viewRoomState.total === 0 ? 0 : (viewRoomState.page - 1) * viewRoomState.limit + 1;
    const end = Math.min(viewRoomState.page * viewRoomState.limit, viewRoomState.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${viewRoomState.total} room(s)`;
    $('pageNumber').textContent = viewRoomState.page;
    $('prevPageBtn').disabled = viewRoomState.page <= 1;
    $('nextPageBtn').disabled = viewRoomState.page >= totalPages;
}

function renderRooms() {
    const grid = $('roomsGrid');

    if (viewRoomState.rooms.length === 0) {
        grid.innerHTML = `<p style="color:var(--text-muted);">No rooms match your filter.</p>`;
        return;
    }

    grid.innerHTML = viewRoomState.rooms
        .map((r) => {
            const isAvailable = String(r.status).toLowerCase() === 'available';
            const encodedName = encodeURIComponent(r.room_name);
            let dataToPass = `roomId=${r.id}&roomName=${encodedName}`;
            if (activeSemester && typeof activeSemester === 'object' && !Array.isArray(activeSemester)) {
                Object.keys(activeSemester).forEach((key) => {
                    dataToPass += `&${encodeURIComponent(key)}=${encodeURIComponent(activeSemester[key])}`;
                });
            }

            return `
                <article class="room-card">
                    <div>
                        <div class="room-card-top">
                            <h3 class="room-name">${r.room_name}</h3>
                            ${roomStatusBadge(r.status)}
                        </div>
                        <p class="room-meta">
                            ${isAvailable
                    ? 'View class schedules &amp; create a reservations'
                    : 'Currently not available for new bookings'
                }
                        </p>
                    </div>
                    <div class="room-card-actions">
                        <button type="button" class="mainContentButton" onclick="window.location.href='InstructorRoomTimetable.html?${dataToPass}'">
                            <i class="fas fa-calendar-day"></i> View Timetable
                        </button>
                    </div>
                </article>
            `;
        })
        .join('');
}

initProtectedPage('instructor', () => {
    $('refreshRoomsBtn').onclick = () => loadRooms();

    $('roomSearchInput').oninput = (e) => {
        viewRoomState.search = e.target.value.trim();
        viewRoomState.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => loadRooms(), 200);
    };

    $('resetRoomFiltersBtn').onclick = () => {
        viewRoomState.search = '';
        viewRoomState.status = '';
        viewRoomState.page = 1;
        $('roomSearchInput').value = '';
        loadRooms();
    };

    $('prevPageBtn').onclick = () => {
        if (viewRoomState.page > 1) {
            viewRoomState.page--;
            loadRooms();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(viewRoomState.total / viewRoomState.limit));
        if (viewRoomState.page < totalPages) {
            viewRoomState.page++;
            loadRooms();
        }
    };

    $('pageSize').onchange = (e) => {
        viewRoomState.limit = parseInt(e.target.value, 10) || 10;
        viewRoomState.page = 1;
        loadRooms();
    };

    loadRooms();
});