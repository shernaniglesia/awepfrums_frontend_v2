const state = {
    subjects: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    includeArchived: false,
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

initProtectedPage('admin', () => {
    bindPaginationEvents();
    loadSubjects();
});

function bindPaginationEvents() {
    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            loadSubjects();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            loadSubjects();
        }
    };

    $('pageSize').onchange = e => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadSubjects();
    };
}

// --- FETCH & RENDER ---
async function loadSubjects() {
    try {
        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            includeArchived: state.includeArchived,
            ...(state.search && { search: state.search }),
        });

        const res = await api(`/api/subjects?${queryParams.toString()}`);
        state.subjects = res.data || [];
        state.total = res.total ?? state.subjects.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load subjects', true);
        $('subjectsTableBody').innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--danger);">Error loading subjects.</td></tr>`;
    }
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} subject(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function renderTable() {
    const tbody = $('subjectsTableBody');

    if (state.subjects.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">No subjects match your filter criteria.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.subjects.map(subj => {
        const isArchived = Boolean(subj.is_archived);
        const createdDate = subj.created_at ? new Date(subj.created_at).toLocaleDateString() : '-';

        const archiveBtn = isArchived
            ? `<button class="mainContentButton primary" data-action="unarchive" data-id="${subj.id}">Unarchive</button>`
            : `<button class="mainContentButton danger" data-action="archive" data-id="${subj.id}">Archive</button>`;

        return `
            <tr>
                <td><span class="chip" style="font-size: 0.75rem; font-weight: 700;">${subj.subject_code}</span></td>
                <td><strong>${subj.subject_description}</strong></td>
                <td>
                    ${isArchived
                ? '<span class="status archived">ARCHIVED</span>'
                : '<span class="status active">ACTIVE</span>'}
                </td>
                <td>${createdDate}</td>
                <td>
                    <div class="actions">
                        <button class="mainContentButton" data-action="edit" data-id="${subj.id}">Edit</button>
                        ${archiveBtn}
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
    searchDebounceTimer = setTimeout(() => loadSubjects(), 200);
};

$('showArchivedCheck').onchange = e => {
    state.includeArchived = e.target.checked;
    state.page = 1;
    loadSubjects();
};

$('resetFiltersBtn').onclick = () => {
    state.search = '';
    state.includeArchived = false;
    state.page = 1;
    $('searchInput').value = '';
    $('showArchivedCheck').checked = false;
    loadSubjects();
};

// --- DIALOG HANDLERS ---
const subjectDialog = $('subjectDialog');
const confirmDialog = $('confirmDialog');

$('addSubjectBtn').onclick = () => {
    $('dialogTitle').textContent = 'Add Subject';
    $('subjectId').value = '';
    $('subjectForm').reset();
    subjectDialog.showModal();
};

$('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => subjectDialog.close();

function openEditSubjectDialog(subj) {
    $('dialogTitle').textContent = 'Edit Subject';
    $('subjectId').value = subj.id;
    $('subjectCode').value = subj.subject_code;
    $('subjectDescription').value = subj.subject_description;
    subjectDialog.showModal();
}

$('subjectForm').onsubmit = async e => {
    e.preventDefault();
    const id = $('subjectId').value;
    const isEdit = Boolean(id);
    const saveBtn = $('saveSubjectBtn');

    const payload = {
        subject_code: $('subjectCode').value.trim(),
        subject_description: $('subjectDescription').value.trim()
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
        if (isEdit) {
            await api(`/api/subjects/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            toast('Subject updated successfully');
        } else {
            await api('/api/subjects', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            toast('Subject created successfully');
        }
        subjectDialog.close();
        loadSubjects();
    } catch (err) {
        toast(err.message || 'Failed to save subject', true);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Subject';
    }
};

// --- TABLE ROW ACTIONS & ARCHIVE CONFIRMATION ---
$('subjectsTableBody').onclick = e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const subj = state.subjects.find(item => String(item.id) === btn.dataset.id);
    if (!subj) return;

    if (btn.dataset.action === 'edit') {
        openEditSubjectDialog(subj);
    } else {
        openConfirmDialog(btn.dataset.action, subj);
    }
};

function openConfirmDialog(action, subj) {
    state.pendingAction = { action, subject: subj };
    const isArchive = action === 'archive';

    $('confirmTitle').textContent = isArchive ? 'Archive Subject' : 'Unarchive Subject';
    $('confirmMessage').textContent = isArchive
        ? `Are you sure you want to archive "${subj.subject_code} - ${subj.subject_description}"?`
        : `Restore "${subj.subject_code} - ${subj.subject_description}" back to active subjects?`;

    $('confirmProceedBtn').className = isArchive ? 'danger mainContentButton' : 'primary mainContentButton';
    $('confirmProceedBtn').textContent = isArchive ? 'Archive' : 'Unarchive';

    confirmDialog.showModal();
}

$('closeConfirmBtn').onclick = $('confirmCancelBtn').onclick = () => confirmDialog.close();

$('confirmProceedBtn').onclick = async () => {
    if (!state.pendingAction) return;
    const { action, subject } = state.pendingAction;
    const isArchived = action === 'archive';

    try {
        await api(`/api/subjects/${subject.id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_archived: isArchived })
        });
        toast(isArchived ? 'Subject archived' : 'Subject unarchived');
        confirmDialog.close();
        loadSubjects();
    } catch (err) {
        toast(err.message || 'Failed to update subject archive status', true);
    }
};