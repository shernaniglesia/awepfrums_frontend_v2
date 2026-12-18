const state = {
    page: 1,
    limit: 10,
    search: "",
    role: "",
    status: "",
    total: 0,
    users: [],
    pending: null
};
let searchTimer = null;

function $(id) {
    return document.getElementById(id);
}

document.querySelectorAll('.toggle-password').forEach(icon => {
    icon.addEventListener('click', function () {
        const targetId = this.dataset.target;
        const field = document.getElementById(targetId);
        const isPassword = field.type === 'password';

        field.type = isPassword ? 'text' : 'password';

        this.classList.toggle('fa-eye', isPassword);
        this.classList.toggle('fa-eye-slash', !isPassword);
    });
});

function toast(msg, error = false) {
    const n = document.createElement("div");
    n.className = "toast" + (error ? " error" : "");
    n.textContent = msg;
    $("toastRegion").append(n);
    setTimeout(() => n.remove(), 4000);
}

initProtectedPage('admin', (session) => {
    loadUsers();
});

// --- API INTEGRATION & DATA FETCHING ---
async function loadUsers() {
    try {
        const queryParams = new URLSearchParams({
            page: state.page,
            limit: state.limit,
            ...(state.search && { search: state.search }),
            ...(state.role && { role: state.role }),
            ...(state.status && { status: state.status })
        });

        const res = await api(`/api/users?${queryParams.toString()}`);
        state.users = res.data || [];
        state.total = res.total || state.users.length;

        renderTable();
        renderPagination();
    } catch (err) {
        toast(err.message || "Failed to load users", true);
        $("usersTableBody").innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--danger);">Error loading users.</td></tr>`;
    }
}

function renderTable() {
    const tbody = $("usersTableBody");
    if (state.users.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted);">No users found.</td></tr>`;
        return;
    }

    tbody.innerHTML = state.users.map(u => {
        const userId = u.user_id ?? u.id;
        const rolesHtml = (u.roles || []).map(r => `<span class="chip">${r}</span>`).join('');
        const createdDate = u.created_at ? new Date(u.created_at).toLocaleDateString() : '-';

        //let actionButtons = `<button class="mainContentButton" data-action="edit" data-id="${userId}">Edit</button>`;
        let actionButtons = ``;
        if (u.status === 'active') {
            actionButtons = `<button class="mainContentButton" data-action="edit" data-id="${userId}">Edit</button>`;
            actionButtons += `<button class="mainContentButton danger" data-action="restrict" data-id="${userId}">Restrict</button>`;
            actionButtons += `<button class="mainContentButton" data-action="archive" data-id="${userId}">Archive</button>`;
        } else if (u.status === 'restricted') {
            actionButtons += `<button class="mainContentButton primary" data-action="activate" data-id="${userId}">Activate</button>`;
            actionButtons += `<button class="mainContentButton" data-action="archive" data-id="${userId}">Archive</button>`;
        } else if (u.status === 'pending') {
            actionButtons += `<button class="mainContentButton primary" data-action="activate" data-id="${userId}">Activate</button>`;
        } else if (u.status === 'archived') {
            actionButtons += `<button class="mainContentButton primary" data-action="activate" data-id="${userId}">Unarchive</button>`;
        }

        return `
                    <tr>
                        <td><strong>${u.first_name} ${u.last_name}</strong></td>
                        <td>${u.email}</td>
                        <td>${rolesHtml || '<span style="color:#94a3b8;">None</span>'}</td>
                        <td><span class="status ${u.status}">${u.status.toUpperCase()}</span></td>
                        <td>${createdDate}</td>
                        <td><div class="actions">${actionButtons}</div></td>
                    </tr>
                `;
    }).join('');
}

function renderPagination() {
    const start = (state.page - 1) * state.limit + 1;
    const end = Math.min(state.page * state.limit, state.total);
    $("paginationInfo").textContent = state.total > 0 ? `Showing ${start}-${end} of ${state.total} user(s)` : 'No users';
    $("pageNumber").textContent = state.page;
}

// --- FILTERS & PAGINATION LISTENERS ---
$("searchInput").oninput = e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.search = e.target.value.trim(); state.page = 1; loadUsers(); }, 350);
};
$("roleFilter").onchange = e => { state.role = e.target.value; state.page = 1; loadUsers(); };
$("statusFilter").onchange = e => { state.status = e.target.value; state.page = 1; loadUsers(); };
$("resetFiltersBtn").onclick = () => {
    state.search = state.role = state.status = "";
    state.page = 1;
    $("searchInput").value = $("roleFilter").value = $("statusFilter").value = "";
    loadUsers();
};
$("prevPageBtn").onclick = () => { if (state.page > 1) { state.page--; loadUsers(); } };
$("nextPageBtn").onclick = () => { if (state.page * state.limit < state.total) { state.page++; loadUsers(); } };
$("pageSize").onchange = e => { state.limit = Number(e.target.value); state.page = 1; loadUsers(); };

// --- TABLE ROW ACTIONS ---
$("usersTableBody").onclick = e => {
    const b = e.target.closest("button[data-action]");
    if (!b) return;
    const u = state.users.find(x => String(x.user_id ?? x.id) === b.dataset.id);
    if (!u) return;
    b.dataset.action === "edit" ? openEditUserDialog(u) : openConfirmDialog(b.dataset.action, u);
};

// --- DIALOG MODAL HANDLERS ---
const userDialog = $("userDialog");
const confirmDialog = $("confirmDialog");

$("addBtn").onclick = () => {
    $("dialogTitle").textContent = "Add user";
    $("userId").value = "";
    $("userForm").reset();
    $("passwordField").style.display = "flex";
    $("password").required = true;
    userDialog.showModal();
};

$("closeDialogBtn").onclick = $("cancelDialogBtn").onclick = () => userDialog.close();

function openEditUserDialog(u) {
    $("dialogTitle").textContent = "Edit user";
    $("userId").value = u.user_id ?? u.id;
    $("firstName").value = u.first_name || '';
    $("lastName").value = u.last_name || '';
    $("email").value = u.email || '';
    $("password").value = '';
    $("passwordField").style.display = "none";
    $("password").required = false;
    $("accountStatus").value = u.status || 'active';

    const userRoles = u.roles || [];
    document.querySelectorAll('input[name="roles"]').forEach(cb => {
        cb.checked = userRoles.includes(cb.value);
    });

    userDialog.showModal();
}

$("userForm").onsubmit = async e => {
    e.preventDefault();
    const userId = $("userId").value;
    const isEdit = Boolean(userId);

    const roles = Array.from(document.querySelectorAll('input[name="roles"]:checked')).map(cb => cb.value);
    if (roles.length === 0) {
        toast("Please select at least one role.", true);
        return;
    }

    const payload = {
        first_name: $("firstName").value.trim(),
        last_name: $("lastName").value.trim(),
        email: $("email").value.trim(),
        roles: roles,
        status: $("accountStatus").value
    };

    if (!isEdit) {
        payload.password = $("password").value;
    }

    try {
        if (isEdit) {
            await api(`/api/users/${userId}`, {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            toast("User updated successfully");
        } else {
            await api('/api/users', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            toast("User created successfully");
        }
        userDialog.close();
        loadUsers();
    } catch (err) {
        toast(err.message || "Failed to save user", true);
    }
};

// --- CONFIRMATION DIALOG (RESTRICT / ACTIVATE / ARCHIVE) ---
function openConfirmDialog(action, u) {
    state.pending = { action, user: u };
    const userId = u.user_id ?? u.id;
    $("confirmTitle").textContent = `${action.charAt(0).toUpperCase() + action.slice(1)} user`;
    $("confirmMessage").textContent = `Are you sure you want to ${action} ${u.first_name} ${u.last_name}?`;

    if (action === 'restrict') {
        $("reasonWrap").classList.remove('hidden');
        $("restrictReason").value = '';
        $("restrictReason").required = true;
    } else {
        $("reasonWrap").classList.add('hidden');
        $("restrictReason").required = false;
    }

    confirmDialog.showModal();
}

$("closeConfirmBtn").onclick = $("confirmCancelBtn").onclick = () => confirmDialog.close();

$("confirmProceedBtn").onclick = async () => {
    if (!state.pending) return;
    const { action, user } = state.pending;
    const userId = user.user_id ?? user.id;

    let newStatus = 'active';
    if (action === 'restrict') newStatus = 'restricted';
    if (action === 'archive') newStatus = 'archived';
    if (action === 'activate') newStatus = 'active';

    const payload = { status: newStatus };
    if (action === 'restrict') {
        payload.reason = $("restrictReason").value.trim();
    }

    try {
        await api(`/api/users/${userId}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
        });
        toast(`User successfully ${action}d`);
        confirmDialog.close();
        loadUsers();
    } catch (err) {
        toast(err.message || `Failed to ${action} user`, true);
    }
};