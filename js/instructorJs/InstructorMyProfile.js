let loadedProfile = null;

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

function getInitials(firstName, lastName) {
    const f = String(firstName || '').trim().charAt(0);
    const l = String(lastName || '').trim().charAt(0);
    return (f + l).toUpperCase() || 'AD';
}

function formatDateManila(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('en-PH', {
        timeZone: 'Asia/Manila',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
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

    // Sync top header display if present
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
                // Keep cached user object in localStorage/sessionStorage in sync if used by auth-guard.js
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
        } catch (err) {
            toast(err.message || 'Failed to update profile.', true);
        } finally {
            saveBtn.disabled = false;
        }
    });

    loadProfile();
});