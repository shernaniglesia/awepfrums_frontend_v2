let loadedProfile = null;
let searchDebounceTimer = null;

const activityState = {
    logs: [],
    page: 1,
    limit: 10,
    total: 0,
    search: '',
    action: '',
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

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getInitials(firstName, lastName) {
    const f = String(firstName || '').trim().charAt(0);
    const l = String(lastName || '').trim().charAt(0);
    return (f + l).toUpperCase() || 'AD';
}

function formatDateManila(ts) {
    if (!ts) return '—';
    const tz = window.ManilaTime?.timeZone || 'Asia/Manila';
    return new Date(ts).toLocaleDateString('en-PH', {
        timeZone: tz,
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

function formatDateTimeManila(ts) {
    if (!ts) return '—';
    const tz = window.ManilaTime?.timeZone || 'Asia/Manila';
    return new Date(ts).toLocaleString('en-PH', {
        timeZone: tz,
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function validateNameField(inputEl, errorEl, label) {
    const val = inputEl.value.trim();
    if (!val) {
        errorEl.textContent = `${label} is required.`;
        return false;
    }
    if (val.length < 2) {
        errorEl.textContent = `${label} must be at least 2 characters.`;
        return false;
    }
    errorEl.textContent = '';
    return true;
}

function renderProfile(profile) {
    loadedProfile = profile;
    const fullName = `${profile.first_name} ${profile.last_name}`.trim();
    const initials = getInitials(profile.first_name, profile.last_name);

    $('cardAvatar').textContent = initials;
    $('cardFullName').textContent = fullName;
    $('cardEmail').textContent = profile.email;

    $('metaActiveRole').innerHTML = `<span class="status active">${String(profile.active_role || 'admin').toUpperCase()}</span>`;
    $('metaAssignedRoles').innerHTML = (profile.roles || [])
        .map((r) => `<span class="chip">${String(r).toUpperCase()}</span>`)
        .join('') || '—';

    const statusCls = profile.status === 'active' ? 'active' : 'restricted';
    $('metaStatus').innerHTML = `<span class="status ${statusCls}">${String(profile.status || '').toUpperCase()}</span>`;
    $('metaVerified').textContent = profile.is_email_verified ? 'Verified' : 'Unverified';
    $('metaCreatedAt').textContent = formatDateManila(profile.created_at);

    $('firstNameInput').value = profile.first_name || '';
    $('lastNameInput').value = profile.last_name || '';
    $('emailInput').value = profile.email || '';
    $('firstNameError').textContent = '';
    $('lastNameError').textContent = '';

    if ($('headerUserName')) $('headerUserName').textContent = fullName;
    if ($('profileAvatar')) $('profileAvatar').textContent = initials;
    if ($('userAvatar')) $('userAvatar').textContent = initials;
}

async function loadProfile() {
    try {
        const res = await api('/api/auth/me');
        if (res && res.data) {
            renderProfile(res.data);
        }
    } catch (err) {
        toast(err.message || 'Failed to load profile.', true);
    }
}

// --- MY ACTIVITY LOGS ---
function renderActivityPagination() {
    const totalPages = Math.max(1, Math.ceil(activityState.total / activityState.limit));
    if (activityState.page > totalPages) {
        activityState.page = totalPages;
    }

    const start = activityState.total === 0 ? 0 : (activityState.page - 1) * activityState.limit + 1;
    const end = Math.min(activityState.page * activityState.limit, activityState.total);

    $('paginationInfo').textContent = `Showing ${start}–${end} of ${activityState.total} log(s)`;
    $('pageNumber').textContent = activityState.page;
    $('prevPageBtn').disabled = activityState.page <= 1;
    $('nextPageBtn').disabled = activityState.page >= totalPages;
}

function renderActivityLogs() {
    const tbody = $('myActivityLogsTbody');
    if (!activityState.logs.length) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#64748b;padding:1rem;">No activity logs found.</td></tr>`;
        return;
    }

    tbody.innerHTML = activityState.logs
        .map((log) => {
            const action = String(log.action || 'EVENT');
            const detailText = log.details || '—';

            return `
                        <tr>
                            <td>${escapeHtml(formatDateTimeManila(log.created_at))}</td>
                            <td><span class="chip">${escapeHtml(action)}</span></td>
                            <td>${escapeHtml(detailText)}</td>
                        </tr>
                    `;
        })
        .join('');
}

async function loadMyActivityLogs() {
    try {
        const params = new URLSearchParams({
            page: activityState.page,
            limit: activityState.limit,
            ...(activityState.search && { search: activityState.search }),
            ...(activityState.action && { action: activityState.action }),
        });

        const res = await api(`/api/activity-logs/my?${params.toString()}`);
        activityState.logs = Array.isArray(res.data) ? res.data : [];
        activityState.total = res.total ?? activityState.logs.length;

        renderActivityLogs();
        renderActivityPagination();
    } catch (err) {
        toast(err.message || 'Failed to load activity logs.', true);
        $('myActivityLogsTbody').innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--danger);padding:1rem;">Unable to load activity logs.</td></tr>`;
    }
}

function bindActivityEvents() {
    $('refreshActivityBtn').onclick = () => loadMyActivityLogs();

    $('activitySearchInput').oninput = (e) => {
        activityState.search = e.target.value.trim();
        activityState.page = 1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => loadMyActivityLogs(), 200);
    };

    $('resetActivityFiltersBtn').onclick = () => {
        activityState.search = '';
        activityState.action = '';
        activityState.page = 1;
        $('activitySearchInput').value = '';
        loadMyActivityLogs();
    };

    $('prevPageBtn').onclick = () => {
        if (activityState.page > 1) {
            activityState.page--;
            loadMyActivityLogs();
        }
    };

    $('nextPageBtn').onclick = () => {
        const totalPages = Math.max(1, Math.ceil(activityState.total / activityState.limit));
        if (activityState.page < totalPages) {
            activityState.page++;
            loadMyActivityLogs();
        }
    };

    $('pageSize').onchange = (e) => {
        activityState.limit = parseInt(e.target.value, 10) || 10;
        activityState.page = 1;
        loadMyActivityLogs();
    };
}

initProtectedPage('instructor', () => {
    const firstInput = $('firstNameInput');
    const lastInput = $('lastNameInput');
    const firstError = $('firstNameError');
    const lastError = $('lastNameError');

    firstInput.addEventListener('input', () => validateNameField(firstInput, firstError, 'First name'));
    lastInput.addEventListener('input', () => validateNameField(lastInput, lastError, 'Last name'));

    $('resetProfileBtn').addEventListener('click', () => {
        if (loadedProfile) {
            renderProfile(loadedProfile);
        }
    });

    $('profileForm').addEventListener('submit', async (e) => {
        e.preventDefault();

        const isFirstOk = validateNameField(firstInput, firstError, 'First name');
        const isLastOk = validateNameField(lastInput, lastError, 'Last name');
        if (!isFirstOk || !isLastOk) return;

        const saveBtn = $('saveProfileBtn');
        saveBtn.disabled = true;

        try {
            const res = await api('/api/auth/me', {
                method: 'PATCH',
                body: JSON.stringify({
                    first_name: firstInput.value.trim(),
                    last_name: lastInput.value.trim(),
                }),
            });

            if (res && res.data) {
                renderProfile(res.data);
                ['user', 'currentUser', 'authUser'].forEach((key) => {
                    for (const store of [localStorage, sessionStorage]) {
                        const raw = store.getItem(key);
                        if (!raw) continue;
                        try {
                            const parsed = JSON.parse(raw);
                            parsed.first_name = res.data.first_name;
                            parsed.last_name = res.data.last_name;
                            store.setItem(key, JSON.stringify(parsed));
                        } catch (_) { }
                    }
                });
            }

            toast(res.message || 'Profile updated successfully.');
            loadMyActivityLogs();
        } catch (err) {
            toast(err.message || 'Failed to update profile.', true);
        } finally {
            saveBtn.disabled = false;
        }
    });

    bindActivityEvents();
    loadProfile();
    loadMyActivityLogs();
});