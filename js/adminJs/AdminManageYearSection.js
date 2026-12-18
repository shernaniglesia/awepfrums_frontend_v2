const state = {
    items: [],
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
    loadYearSections();
});

function bindPaginationEvents() {
    $('prevPageBtn').onclick = () => {
        if (state.page > 1) {
            state.page--;
            loadYearSections();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        if (state.page < totalPages) {
            state.page++;
            loadYearSections();
        }
    };

    $('pageSize').onchange = e => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadYearSections();
    };
}

// --- FETCH & RENDER ---
async function loadYearSections() {
    try {
        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            includeArchived: state.includeArchived,
            ...(state.search && { search: state.search }),
        });

        const res = await api(`/api/year-sections?${queryParams.toString()}`);
        state.items = res.data || [];
        state.total = res.total ?? state.items.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load year & sections', true);
        $('yearSectionsTableBody').innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--danger);">Error loading year &amp; sections.</td></tr>`;
    }
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.total / state.limit));
    if (state.page > totalPages) {
        state.page = totalPages;
    }

    const start = state.total === 0 ? 0 : (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${state.total} section(s)`;
    $('pageNumber').textContent = state.page;
    $('prevPageBtn').disabled = state.page <= 1;
    $('nextPageBtn').disabled = state.page >= totalPages;
}

function renderTable() {
    const tbody = $('yearSectionsTableBody');

    if (state.items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">No year &amp; sections match your filter criteria.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.items.map(item => {
        const isArchived = Boolean(item.is_archived);
        const createdDate = item.created_at ? new Date(item.created_at).toLocaleDateString() : '-';

        const archiveBtn = isArchived
            ? `<button class="mainContentButton primary" data-action="unarchive" data-id="${item.id}">Unarchive</button>`
            : `<button class="mainContentButton danger" data-action="archive" data-id="${item.id}">Archive</button>`;

        return `
            <tr>
                <td><strong>${item.section_name}</strong></td>
                <td>
                    ${isArchived
                ? '<span class="status archived">ARCHIVED</span>'
                : '<span class="status active">ACTIVE</span>'}
                </td>
                <td>${createdDate}</td>
                <td>
                    <div class="actions">
                        <button class="mainContentButton" data-action="edit" data-id="${item.id}">Edit</button>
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
    searchDebounceTimer = setTimeout(() => loadYearSections(), 200);
};

$('showArchivedCheck').onchange = e => {
    state.includeArchived = e.target.checked;
    state.page = 1;
    loadYearSections();
};

$('resetFiltersBtn').onclick = () => {
    state.search = '';
    state.includeArchived = false;
    state.page = 1;
    $('searchInput').value = '';
    $('showArchivedCheck').checked = false;
    loadYearSections();
};

// --- DIALOG HANDLERS ---
const yearSectionDialog = $('yearSectionDialog');
const confirmDialog = $('confirmDialog');

$('addYearSectionBtn').onclick = () => {
    $('dialogTitle').textContent = 'Add Year & Section';
    $('yearSectionId').value = '';
    $('yearSectionForm').reset();
    yearSectionDialog.showModal();
};

$('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => yearSectionDialog.close();

function openEditYearSectionDialog(item) {
    $('dialogTitle').textContent = 'Edit Year & Section';
    $('yearSectionId').value = item.id;
    $('sectionName').value = item.section_name;
    yearSectionDialog.showModal();
}

$('yearSectionForm').onsubmit = async e => {
    e.preventDefault();
    const id = $('yearSectionId').value;
    const isEdit = Boolean(id);
    const saveBtn = $('saveYearSectionBtn');

    const payload = {
        section_name: $('sectionName').value.trim()
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
        if (isEdit) {
            await api(`/api/year-sections/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            toast('Year & section updated successfully');
        } else {
            await api('/api/year-sections', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            toast('Year & section created successfully');
        }
        yearSectionDialog.close();
        loadYearSections();
    } catch (err) {
        toast(err.message || 'Failed to save year & section', true);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save';
    }
};

// --- TABLE ROW ACTIONS & ARCHIVE CONFIRMATION ---
$('yearSectionsTableBody').onclick = e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const item = state.items.find(row => String(row.id) === btn.dataset.id);
    if (!item) return;

    if (btn.dataset.action === 'edit') {
        openEditYearSectionDialog(item);
    } else {
        openConfirmDialog(btn.dataset.action, item);
    }
};

function openConfirmDialog(action, item) {
    state.pendingAction = { action, item };
    const isArchive = action === 'archive';

    $('confirmTitle').textContent = isArchive ? 'Archive Year & Section' : 'Unarchive Year & Section';
    $('confirmMessage').textContent = isArchive
        ? `Are you sure you want to archive "${item.section_name}"?`
        : `Restore "${item.section_name}" back to active year & sections?`;

    $('confirmProceedBtn').className = isArchive ? 'danger mainContentButton' : 'primary mainContentButton';
    $('confirmProceedBtn').textContent = isArchive ? 'Archive' : 'Unarchive';

    confirmDialog.showModal();
}

$('closeConfirmBtn').onclick = $('confirmCancelBtn').onclick = () => confirmDialog.close();

$('confirmProceedBtn').onclick = async () => {
    if (!state.pendingAction) return;
    const { action, item } = state.pendingAction;
    const isArchived = action === 'archive';

    try {
        await api(`/api/year-sections/${item.id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_archived: isArchived })
        });
        toast(isArchived ? 'Year & section archived' : 'Year & section unarchived');
        confirmDialog.close();
        loadYearSections();
    } catch (err) {
        toast(err.message || 'Failed to update archive status', true);
    }
};