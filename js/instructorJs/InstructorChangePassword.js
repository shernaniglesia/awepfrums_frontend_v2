function $(id) {
    return document.getElementById(id);
}

const currentPasswordInput = $('currentPassword');
const currentPasswordError = $('currentPasswordError');
const password = $('password');
const passwordError = $('passwordError');
const confirmPassword = $('confirmPassword');
const confirmPasswordError = $('confirmPasswordError');

const reqLength = $('reqLength');
const reqUpper = $('reqUpper');
const reqLower = $('reqLower');
const reqNum = $('reqNum');
const reqSpecial = $('reqSpecial');
const strengthLabel = $('strengthLabel');
const strengthSegments = [...document.querySelectorAll('#strengthBars .strength-seg')];

function toast(msg, error = false) {
    const region = $('toastRegion');
    const n = document.createElement('div');
    n.className = 'toast' + (error ? ' error' : '');
    n.textContent = msg;
    region.append(n);
    setTimeout(() => n.remove(), 4000);
}

function updateStrengthMeter(checks) {
    const total = checks.length;
    const passed = checks.filter(Boolean).length;

    strengthSegments.forEach((seg, idx) => {
        seg.className = 'strength-seg';
        if (passed === 0) return;

        if (idx < passed) {
            if (passed <= 2) seg.classList.add('active-weak');
            else if (passed === 3) seg.classList.add('active-fair');
            else if (passed === 4) seg.classList.add('active-good');
            else seg.classList.add('active-strong');
        }
    });

    if (passed === 0) {
        strengthLabel.className = 'strength-label';
        strengthLabel.textContent = 'Not entered';
    } else if (passed <= 2) {
        strengthLabel.className = 'strength-label weak';
        strengthLabel.textContent = `Weak (${passed}/${total})`;
    } else if (passed === 3) {
        strengthLabel.className = 'strength-label fair';
        strengthLabel.textContent = `Fair (${passed}/${total})`;
    } else if (passed === 4) {
        strengthLabel.className = 'strength-label good';
        strengthLabel.textContent = `Good (${passed}/${total})`;
    } else {
        strengthLabel.className = 'strength-label strong';
        strengthLabel.textContent = `Strong (${passed}/${total})`;
    }
}

function validatePassword() {
    const val = password.value;

    const hasLength = val.length >= 8;
    const hasUpper = /[A-Z]/.test(val);
    const hasLower = /[a-z]/.test(val);
    const hasNum = /[0-9]/.test(val);
    const hasSpecial = /[@$!%*?&]/.test(val);

    updateStrengthMeter([hasLength, hasUpper, hasLower, hasNum, hasSpecial]);

    if (!val.trim()) {
        passwordError.textContent = 'Password is required.';
    } else if (!(hasLength && hasUpper && hasLower && hasNum && hasSpecial)) {
        passwordError.textContent = 'Password does not meet all requirements.';
    } else {
        passwordError.textContent = '';
    }

    const updateUI = (el, isValid) => {
        const icon = el.querySelector('i');
        if (isValid) {
            el.className = 'requirement valid';
            icon.className = 'fas fa-check-circle';
        } else {
            el.className = 'requirement invalid';
            icon.className = 'fas fa-times-circle';
        }
    };

    if (val.length > 0) {
        updateUI(reqLength, hasLength);
        updateUI(reqUpper, hasUpper);
        updateUI(reqLower, hasLower);
        updateUI(reqNum, hasNum);
        updateUI(reqSpecial, hasSpecial);
    } else {
        document.querySelectorAll('.requirement').forEach((el) => {
            el.className = 'requirement';
            el.querySelector('i').className = 'fas fa-circle';
        });
    }

    return hasLength && hasUpper && hasLower && hasNum && hasSpecial;
}

function validateConfirmPassword() {
    if (!confirmPassword.value.trim()) {
        confirmPasswordError.textContent = 'Please confirm your new password.';
        return false;
    }
    if (confirmPassword.value !== password.value) {
        confirmPasswordError.textContent = 'Passwords do not match.';
        return false;
    }
    confirmPasswordError.textContent = '';
    return true;
}

function resetChecklistUI() {
    passwordError.textContent = '';
    confirmPasswordError.textContent = '';
    currentPasswordError.textContent = '';
    updateStrengthMeter([false, false, false, false, false]);
    document.querySelectorAll('.requirement').forEach((el) => {
        el.className = 'requirement';
        el.querySelector('i').className = 'fas fa-circle';
    });
}

password.addEventListener('input', () => {
    validatePassword();
    if (confirmPassword.value.length > 0) {
        validateConfirmPassword();
    }
});

confirmPassword.addEventListener('input', validateConfirmPassword);

currentPasswordInput.addEventListener('input', () => {
    currentPasswordError.textContent = currentPasswordInput.value.trim()
        ? ''
        : 'Current password is required.';
});

document.querySelectorAll('.toggle-vis-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
        const target = $(btn.dataset.target);
        if (!target) return;
        const nextType = target.type === 'password' ? 'text' : 'password';
        target.type = nextType;
        const icon = btn.querySelector('i');
        if (icon) {
            icon.className = nextType === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
        }
    });
});

$('resetFormBtn').addEventListener('click', () => {
    setTimeout(resetChecklistUI, 0);
});

initProtectedPage('instructor', () => {
    const form = $('changePasswordForm');
    const submitBtn = $('submitPasswordBtn');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const currentVal = currentPasswordInput.value;
        if (!currentVal.trim()) {
            currentPasswordError.textContent = 'Current password is required.';
        } else {
            currentPasswordError.textContent = '';
        }

        const isPassValid = validatePassword();
        const isConfirmValid = validateConfirmPassword();

        if (!currentVal.trim() || !isPassValid || !isConfirmValid) {
            return;
        }

        submitBtn.disabled = true;
        try {
            const res = await api('/api/auth/change-password', {
                method: 'PATCH',
                body: JSON.stringify({
                    currentPassword: currentVal,
                    newPassword: password.value,
                    confirmPassword: confirmPassword.value,
                }),
            });

            toast(res.message || 'Password updated successfully.');
            form.reset();
            resetChecklistUI();
        } catch (err) {
            toast(err.message || 'Failed to change password.', true);
        } finally {
            submitBtn.disabled = false;
        }
    });
});