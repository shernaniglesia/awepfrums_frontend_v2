const state = {
    semesters: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    status: '',
    includeArchived: false,
    pendingAction: null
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

initProtectedPage('admin', (session) => {
    bindPaginationEvents();
    loadSemesters();
});

function bindPaginationEvents() {
    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            loadSemesters();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            loadSemesters();
        }
    };

    $('pageSize').onchange = e => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadSemesters();
    };
}

// --- FETCH & RENDER ---
async function loadSemesters() {
    try {
        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            includeArchived: state.includeArchived,
            ...(state.search && { search: state.search }),
            ...(state.status !== '' && { status: state.status }),
        });

        const res = await api(`/api/semesters?${queryParams.toString()}`);
        state.semesters = res.data || [];
        state.total = res.total ?? state.semesters.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load semesters', true);
        $('semestersTableBody').innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--danger);">Error loading semesters.</td></tr>`;
    }
}


function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} semester(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function renderTable() {
    const tbody = $('semestersTableBody');

    if (state.semesters.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; color: var(--text-muted);">
                    No semesters match your filter criteria.
                </td>
            </tr>`;
        return;
    }

    tbody.innerHTML = state.semesters.map(semester => {
        const isArchived = Boolean(semester.is_archived);
        const isActive = String(semester.is_active) === '1';

        const archiveBtn = isArchived
            ? `<button class="mainContentButton primary" data-action="unarchive" data-id="${semester.id}">Unarchive</button>`
            : `<button class="mainContentButton danger" data-action="archive" data-id="${semester.id}">Archive</button>`;

        return `
            <tr>
                <td><strong>${semester.semester_name}</strong></td>
                <td>${semester.school_year}</td>
                <td>${new Date(semester.start_date).toLocaleDateString()}</td>
                <td>${new Date(semester.end_date).toLocaleDateString()}</td>
                <td>
                    ${isActive
                ? '<span class="status active">ACTIVE</span>'
                : '<span class="status inactive">INACTIVE</span>'}
                </td>
                <td>
                    ${isArchived
                ? '<span class="status archived">ARCHIVED</span>'
                : '<span class="status active">ACTIVE</span>'}
                </td>
                <td>
                    <div class="actions">
                        <button class="mainContentButton"
                            data-action="edit" data-id="${semester.id}">Edit</button>
                        ${archiveBtn}
                        ${!isActive && !isArchived
                ? `<button class="mainContentButton primary"
                                data-action="setActive" data-id="${semester.id}">
                                Set Active
                            </button>`
                : ''}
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
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => loadSemesters(), 200);
};

$('statusFilter').onchange = e => {
    state.status = e.target.value;
    state.page = 1;
    loadSemesters();
};

$('showArchivedCheck').onchange = e => {
    state.includeArchived = e.target.checked;
    state.page = 1;
    loadSemesters();
};

$('resetFiltersBtn').onclick = () => {
    state.search = '';
    state.status = '';
    state.includeArchived = false;
    state.page = 1;
    $('searchInput').value = '';
    $('statusFilter').value = '';
    $('showArchivedCheck').checked = false;
    loadSemesters();
};

// --- DIALOG HANDLERS ---
const semesterDialog = $('semesterDialog');
const confirmDialog = $('confirmDialog');

$('addSemesterBtn').onclick = () => {
    $('dialogTitle').textContent = 'Add Semester';
    $('semesterId').value = '';
    $('semesterForm').reset();
    semesterDialog.showModal();
};

$('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => semesterDialog.close();

function openEditSemesterDialog(semester) {
    $('dialogTitle').textContent = 'Edit Semester';
    $('semesterId').value = semester.id;
    $('semesterName').value = semester.semester_name;
    $('schoolYear').value = semester.school_year;
    $('startDate').value = semester.start_date ? semester.start_date.split('T')[0] : '';
    $('endDate').value = semester.end_date ? semester.end_date.split('T')[0] : '';
    $('isActiveCheck').checked = Boolean(semester.is_active);
    semesterDialog.showModal();
}

$('semesterForm').onsubmit = async e => {
    e.preventDefault();
    const id = $('semesterId').value;
    const isEdit = Boolean(id);
    const saveBtn = $('saveSemesterBtn');

    const payload = {
        semester_name: $('semesterName').value.trim(),
        school_year: $('schoolYear').value.trim(),
        start_date: $('startDate').value,
        end_date: $('endDate').value,
        is_active: $('isActiveCheck').checked
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
        if (isEdit) {
            await api(`/api/semesters/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            toast('Semester updated successfully');
        } else {
            await api('/api/semesters', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            toast('Semester created successfully');
        }
        semesterDialog.close();
        loadSemesters();
    } catch (err) {
        toast(err.message || 'Failed to save semester', true);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Semester';
    }
};

function openSetActiveConfirmation(semester) {
    state.pendingAction = {
        action: 'setActive',
        semester
    };

    $('confirmTitle').textContent = 'Set Active Semester';

    $('confirmMessage').textContent =
        `Are you sure you want to set "${semester.semester_name}" (${semester.school_year}) as the active semester? All other semesters will automatically be marked inactive.`;

    $('confirmProceedBtn').className =
        'primary mainContentButton';

    $('confirmProceedBtn').textContent = 'Set Active';

    confirmDialog.showModal();
}


// --- TABLE ROW ACTIONS & ARCHIVE CONFIRMATION ---
$('semestersTableBody').onclick = e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const semester = state.semesters.find(s => String(s.id) === btn.dataset.id);
    if (!semester) return;

    if (btn.dataset.action === 'edit') {
        openEditSemesterDialog(semester);
    } else if (btn.dataset.action === 'setActive') {
        openSetActiveConfirmation(semester);
    } else {
        openConfirmDialog(btn.dataset.action, semester);
    }
};

function openConfirmDialog(action, semester) {
    state.pendingAction = { action, semester };
    const isArchive = action === 'archive';

    $('confirmTitle').textContent = isArchive ? 'Archive Semester' : 'Unarchive Semester';
    $('confirmMessage').textContent = isArchive
        ? `Are you sure you want to archive "${semester.semester_name}"? It will be hidden from active semester.`
        : `Restore "${semester.semester_name}" back?`;

    $('confirmProceedBtn').className = isArchive ? 'danger mainContentButton' : 'primary mainContentButton';
    $('confirmProceedBtn').textContent = isArchive ? 'Archive' : 'Unarchive';

    confirmDialog.showModal();
}

$('closeConfirmBtn').onclick = $('confirmCancelBtn').onclick = () => confirmDialog.close();


$('confirmProceedBtn').onclick = async () => {
    if (!state.pendingAction) return;

    const { action, semester } = state.pendingAction;
    const proceedBtn = $('confirmProceedBtn');

    proceedBtn.disabled = true;

    try {
        if (action === 'setActive') {
            await api(`/api/semesters/${semester.id}`, {
                method: 'PUT',
                body: JSON.stringify({
                    is_active: true
                })
            });

            toast(`"${semester.semester_name}" is now the active semester.`);

        } else {
            const isArchived = action === 'archive';

            await api(`/api/semesters/${semester.id}`, {
                method: 'PUT',
                body: JSON.stringify({
                    is_archived: isArchived
                })
            });

            toast(isArchived
                ? 'Semester archived successfully.'
                : 'Semester unarchived successfully.');
        }

        confirmDialog.close();
        state.pendingAction = null;

        await loadSemesters();

    } catch (err) {
        toast(err.message || 'Failed to update semester.', true);
    } finally {
        proceedBtn.disabled = false;
    }
};