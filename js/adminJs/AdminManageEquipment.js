const state = {
    equipments: [],
    categories: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    category: '',
    status: '',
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
initProtectedPage('admin', (session) => {
    bindEquipmentEvents();
    loadEquipment();
});

function bindEquipmentEvents() {
    $('searchInput').oninput = e => {
        state.search = e.target.value.trim();
        state.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => loadEquipment(), 200);
    };

    $('categoryFilter').onchange = e => {
        state.category = e.target.value;
        state.page = 1;
        loadEquipment();
    };

    $('statusFilter').onchange = e => {
        state.status = e.target.value;
        state.page = 1;
        loadEquipment();
    };

    $('showArchivedCheck').onchange = e => {
        state.includeArchived = e.target.checked;
        state.page = 1;
        loadEquipment();
    };

    $('resetFiltersBtn').onclick = () => {
        state.search = '';
        state.category = '';
        state.status = '';
        state.includeArchived = false;
        state.page = 1;
        $('searchInput').value = '';
        $('categoryFilter').value = '';
        $('statusFilter').value = '';
        $('showArchivedCheck').checked = false;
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

    $('pageSize').onchange = e => {
        state.limit = parseInt(e.target.value, 10) || 10;
        state.page = 1;
        loadEquipment();
    };
}

// --- FETCH & RENDER ---
async function loadEquipment() {
    try {
        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            includeArchived: state.includeArchived,
            ...(state.search && { search: state.search }),
            ...(state.category && { category: state.category }),
            ...(state.status && { status: state.status }),
        });

        const allCatParams = new URLSearchParams({
            page: 1,
            limit: 1000,
            includeArchived: state.includeArchived,
        });

        const [res, allRes] = await Promise.all([
            api(`/api/equipments?${queryParams.toString()}`),
            api(`/api/equipments?${allCatParams.toString()}`),
        ]);

        state.equipments = res.data || [];
        state.total = res.total ?? state.equipments.length;

        const allItems = allRes.data || state.equipments;
        state.categories = [...new Set(allItems.map(e => e.category).filter(Boolean))].sort();

        populateCategoryDropdown();
        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || 'Failed to load equipment inventory', true);
        $('equipmentTableBody').innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--danger);">Error loading equipment.</td></tr>`;
    }
}

function populateCategoryDropdown() {
    const select = $('categoryFilter');
    const currentSelection = state.category || select.value;

    select.innerHTML = '<option value="">All categories</option>' +
        state.categories.map(cat => `<option value="${cat}">${cat}</option>`).join('');

    if (state.categories.includes(currentSelection)) {
        select.value = currentSelection;
    }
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

function renderTable() {
    const tbody = $('equipmentTableBody');

    if (state.equipments.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted);">No equipment matches your filter criteria.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.equipments.map(eq => {
        const isArchived = Boolean(eq.is_archived);
        let statusBadgeClass = 'inactive';
        if (eq.status === 'available') statusBadgeClass = 'active';
        else if (eq.status === 'in_use' || eq.status === 'maintenance') statusBadgeClass = 'restricted';
        else if (eq.status === 'unavailable') statusBadgeClass = 'archived';

        const archiveBtn = isArchived
            ? `<button class="mainContentButton primary" data-action="unarchive" data-id="${eq.id}">Unarchive</button>`
            : `<button class="mainContentButton danger" data-action="archive" data-id="${eq.id}">Archive</button>`;

        return `
            <tr>
                <td><strong>${eq.name}</strong></td>
                <td><span class="chip">${eq.category}</span></td>
                <td style="max-width: 260px; overflow: hidden; text-overflow: ellipsis;">${eq.description || '-'}</td>
                <td><span class="status ${statusBadgeClass}">${eq.status.replace('_', ' ').toUpperCase()}</span></td>
                <td>
                    ${isArchived
                ? '<span class="status archived">ARCHIVED</span>'
                : '<span class="status active">ACTIVE</span>'}
                </td>
                <td>
                    <div class="actions">
                        <button class="mainContentButton" data-action="edit" data-id="${eq.id}">Edit</button>
                        ${archiveBtn}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// --- DIALOG HANDLERS ---
const equipmentDialog = $('equipmentDialog');
const confirmDialog = $('confirmDialog');

$('addEquipmentBtn').onclick = () => {
    $('dialogTitle').textContent = 'Add Equipment';
    $('equipmentId').value = '';
    $('equipmentForm').reset();
    $('eqStatus').value = 'available';
    equipmentDialog.showModal();
};

$('closeDialogBtn').onclick = $('cancelDialogBtn').onclick = () => equipmentDialog.close();

function openEditEquipmentDialog(eq) {
    $('dialogTitle').textContent = 'Edit Equipment';
    $('equipmentId').value = eq.id;
    $('eqName').value = eq.name;
    $('eqCategory').value = eq.category;
    $('eqDescription').value = eq.description || '';
    $('eqStatus').value = eq.status;
    equipmentDialog.showModal();
}

$('equipmentForm').onsubmit = async e => {
    e.preventDefault();
    const id = $('equipmentId').value;
    const isEdit = Boolean(id);
    const saveBtn = $('saveEquipmentBtn');

    const payload = {
        name: $('eqName').value.trim(),
        category: $('eqCategory').value.trim(),
        description: $('eqDescription').value.trim(),
        status: $('eqStatus').value
    };

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
        if (isEdit) {
            await api(`/api/equipments/${id}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            toast('Equipment updated successfully');
        } else {
            await api('/api/equipments', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            toast('Equipment added successfully');
        }
        equipmentDialog.close();
        loadEquipment();
    } catch (err) {
        toast(err.message || 'Failed to save equipment', true);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Equipment';
    }
};

// --- TABLE ROW ACTIONS & ARCHIVE CONFIRMATION ---
$('equipmentTableBody').onclick = e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const eq = state.equipments.find(item => String(item.id) === btn.dataset.id);
    if (!eq) return;

    if (btn.dataset.action === 'edit') {
        openEditEquipmentDialog(eq);
    } else {
        openConfirmDialog(btn.dataset.action, eq);
    }
};

function openConfirmDialog(action, eq) {
    state.pendingAction = { action, equipment: eq };
    const isArchive = action === 'archive';

    $('confirmTitle').textContent = isArchive ? 'Archive Equipment' : 'Unarchive Equipment';
    $('confirmMessage').textContent = isArchive
        ? `Are you sure you want to archive "${eq.name}"? Borrowers will no longer be able to reserve it.`
        : `Restore "${eq.name}" back to active equipment inventory?`;

    $('confirmProceedBtn').className = isArchive ? 'mainContentButton danger' : 'mainContentButton primary';
    $('confirmProceedBtn').textContent = isArchive ? 'Archive' : 'Unarchive';

    confirmDialog.showModal();
}

$('closeConfirmBtn').onclick = $('confirmCancelBtn').onclick = () => confirmDialog.close();

$('confirmProceedBtn').onclick = async () => {
    if (!state.pendingAction) return;
    const { action, equipment } = state.pendingAction;
    const isArchived = action === 'archive';

    try {
        await api(`/api/equipments/${equipment.id}`, {
            method: 'PUT',
            body: JSON.stringify({ is_archived: isArchived })
        });
        toast(isArchived ? 'Equipment archived' : 'Equipment unarchived');
        confirmDialog.close();
        loadEquipment();
    } catch (err) {
        toast(err.message || 'Failed to update equipment archive state', true);
    }
};