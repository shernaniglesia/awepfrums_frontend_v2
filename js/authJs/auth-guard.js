// const API_BASE = 'http://localhost:3000';

// const ROLE_DASHBOARDS = {
//     admin: '../../html/adminPages/AdminDashboard.html',
//     instructor: '../../html/instructorPages/InstructorDashboard.html',
//     student: '../../html/studentPages/StudentDashboard.html',
// };

// let refreshPromise = null;

// function token() {
//     return localStorage.getItem('access_token');
// }

// function saveSession(authData) {
//     localStorage.setItem('access_token', authData.access_token);
//     if (authData.refresh_token) {
//         localStorage.setItem('refresh_token', authData.refresh_token);
//     }
//     localStorage.setItem('active_role', authData.active_role);
//     if (authData.user) {
//         localStorage.setItem('user_info', JSON.stringify(authData.user));
//     }
// }

// function redirectToDashboard(role) {
//     const target = ROLE_DASHBOARDS[role];
//     window.location.href = target || '../../html/authPages/Login.html';
// }

// function enforceRoleAccess(expectedRole) {
//     const accessToken = token();
//     const activeRole = localStorage.getItem('active_role');
//     const userRaw = localStorage.getItem('user_info');

//     if (!accessToken || !activeRole || !userRaw) {
//         window.location.href = '../../html/authPages/Login.html';
//         return null;
//     }

//     if (activeRole !== expectedRole) {
//         redirectToDashboard(activeRole);
//         return null;
//     }

//     return {
//         token: accessToken,
//         activeRole,
//         user: JSON.parse(userRaw),
//     };
// }

// async function refreshAccessToken() {
//     if (refreshPromise) return refreshPromise;

//     console.log("refreshing");
//     refreshPromise = (async () => {
//         const refreshToken = localStorage.getItem('refresh_token');
//         if (!refreshToken) throw new Error('No refresh token available.');

//         const response = await fetch(`${API_BASE}/api/auth/refresh-token`, {
//             method: 'POST',
//             headers: { 'Content-Type': 'application/json' },
//             body: JSON.stringify({ refresh_token: refreshToken }),
//         });

//         const data = await response.json().catch(() => null);
//         if (!response.ok || !data?.access_token) {
//             throw new Error(data?.message || 'Session expired. Please sign in again.');
//         }

//         localStorage.setItem('access_token', data.access_token);
//         if (data.active_role) {
//             localStorage.setItem('active_role', data.active_role);
//         }
//         return data.access_token;
//     })();

//     try {
//         return await refreshPromise;
//     } finally {
//         refreshPromise = null;
//     }
// }

// /**
//  * 1. Public API Helper (For Login, Signup, OTP, Forgot/Reset Password, Role Selection)
//  * Does NOT attach expired tokens or redirect on 401.
//  */
// async function publicApi(path, options = {}) {
//     const headers = {
//         'Content-Type': 'application/json',
//         ...(options.headers || {}),
//     };

//     const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
//     const data = res.status === 204 ? null : await res.json().catch(() => null);

//     if (!res.ok) {
//         const validationMsg = data?.errors ? Object.values(data.errors).flat().join(', ') : null;
//         const error = new Error(validationMsg || data?.message || data?.error || `Request failed (${res.status})`);
//         if (data) Object.assign(error, data);
//         throw error;
//     }

//     return data;
// }

// /**
//  * 2. Protected Centralized API Helper (For Admin, Instructor, Student modules)
//  * Automatically attaches Bearer token, refreshes on 401, parses JSON, and throws clean Errors.
//  */
// async function api(path, options = {}) {
//     const buildHeaders = (customToken) => {
//         const headers = { ...(options.headers || {}) };
//         // Only set JSON Content-Type if body is not FormData
//         if (!(options.body instanceof FormData) && !headers['Content-Type']) {
//             headers['Content-Type'] = 'application/json';
//         }
//         const activeToken = customToken || token();
//         if (activeToken) {
//             headers.Authorization = `Bearer ${activeToken}`;
//         }
//         return headers;
//     };

//     let res = await fetch(`${API_BASE}${path}`, {
//         ...options,
//         headers: buildHeaders(),
//     });

//     // Auto-refresh expired access token once on 401
//     if (res.status === 401) {
//         try {
//             const newAccessToken = await refreshAccessToken();
//             res = await fetch(`${API_BASE}${path}`, {
//                 ...options,
//                 headers: buildHeaders(newAccessToken),
//             });
//         } catch (refreshError) {
//             await logoutUser();
//             throw refreshError;
//         }
//     }

//     const data = res.status === 204 ? null : await res.json().catch(() => null);

//     if (!res.ok) {
//         const validationMsg = data?.errors ? Object.values(data.errors).flat().join(', ') : null;
//         throw new Error(validationMsg || data?.message || data?.error || `Request failed (${res.status})`);
//     }

//     return data;
// }

// async function logoutUser() {
//     const accessToken = token();
//     const refreshToken = localStorage.getItem('refresh_token');

//     try {
//         if (accessToken && refreshToken) {
//             await fetch(`${API_BASE}/api/auth/logout`, {
//                 method: 'POST',
//                 headers: {
//                     'Content-Type': 'application/json',
//                     Authorization: `Bearer ${accessToken}`,
//                 },
//                 body: JSON.stringify({ refresh_token: refreshToken }),
//             });
//         }
//     } catch (err) {
//         console.error('Logout API notice:', err);
//     } finally {
//         localStorage.removeItem('access_token');
//         localStorage.removeItem('refresh_token');
//         localStorage.removeItem('active_role');
//         localStorage.removeItem('user_info');
//         sessionStorage.clear();
//         window.location.href = '../../html/authPages/Login.html';
//     }
// }

// /**
//  * Standardized initialization helper for protected dashboard & management pages.
//  * Handles role enforcement, header user names/initials, and logout bindings.
//  * 
//  * @param {string} expectedRole - e.g. 'admin', 'instructor', 'student'
//  * @param {Function} onLoadCallback - Page-specific loading function (e.g. loadRooms)
//  */
// function initProtectedPage(expectedRole, onLoadCallback) {
//   const session = enforceRoleAccess(expectedRole);
//   if (!session) return null;

//   // Populate user info in header dropdown if elements exist
//   if (session.user) {
//     const fullName = `${session.user.first_name || ''} ${session.user.last_name || ''}`.trim();
//     const initials = `${session.user.first_name?.[0] || ''}${session.user.last_name?.[0] || ''}`.toUpperCase();

//     const nameEl = document.getElementById('headerUserName') || document.getElementById('nav-user-name');
//     const roleEl = document.getElementById('headerUserRole') || document.getElementById('nav-role-badge');
//     const profileAvatarEl = document.getElementById('profileAvatar');
//     const userAvatarEl = document.getElementById('userAvatar');

//     if (nameEl) nameEl.textContent = fullName;
//     if (roleEl) roleEl.textContent = session.activeRole.toUpperCase();
//     if (profileAvatarEl) profileAvatarEl.textContent = initials;
//     if (userAvatarEl) userAvatarEl.textContent = initials;
//   }

//   // Wire up logout buttons automatically if present
//   const logoutBtn = document.getElementById('logout-btn') || document.querySelector('.menu-item.logout');
//   if (logoutBtn && !logoutBtn.hasAttribute('data-logout-bound')) {
//     logoutBtn.setAttribute('data-logout-bound', 'true');
//     logoutBtn.addEventListener('click', (e) => {
//       e.preventDefault();
//       logoutUser();
//     });
//   }

//   // Execute page-specific loading logic
//   if (typeof onLoadCallback === 'function') {
//     onLoadCallback(session);
//   }

//   return session;
// }

const API_BASE = 'http://localhost:3000';

const ROLE_DASHBOARDS = {
    admin: '../../html/adminPages/AdminDashboard.html',
    instructor: '../../html/instructorPages/InstructorDashboard.html',
    student: '../../html/studentPages/StudentDashboard.html',
};

let refreshPromise = null;
let isLoggingOut = false;

function token() {
    return localStorage.getItem('access_token');
}

function saveSession(authData) {
    localStorage.setItem('access_token', authData.access_token);
    if (authData.refresh_token) {
        localStorage.setItem('refresh_token', authData.refresh_token);
    }
    localStorage.setItem('active_role', authData.active_role);
    if (authData.user) {
        localStorage.setItem('user_info', JSON.stringify(authData.user));
    }
}

function redirectToDashboard(role) {
    const target = ROLE_DASHBOARDS[role];
    window.location.href = target || '../../html/authPages/Login.html';
}

function enforceRoleAccess(expectedRole) {
    const accessToken = token();
    const activeRole = localStorage.getItem('active_role');
    const userRaw = localStorage.getItem('user_info');

    if (!accessToken || !activeRole || !userRaw) {
        window.location.href = '../../html/authPages/Login.html';
        return null;
    }

    if (activeRole !== expectedRole) {
        redirectToDashboard(activeRole);
        return null;
    }

    return {
        token: accessToken,
        activeRole,
        user: JSON.parse(userRaw),
    };
}

function showLogoutLoader(message = 'Logging out…') {
    let overlay = document.getElementById('global-logout-loader');

    if (!overlay) {
        if (!document.getElementById('global-logout-loader-style')) {
            const style = document.createElement('style');
            style.id = 'global-logout-loader-style';
            style.textContent = `
                #global-logout-loader {
                    position: fixed;
                    inset: 0;
                    z-index: 99999;
                    background: rgba(15, 23, 42, 0.55);
                    backdrop-filter: blur(4px);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    opacity: 0;
                    transition: opacity 0.18s ease;
                }
                #global-logout-loader.visible {
                    opacity: 1;
                }
                .logout-loader-card {
                    background: #ffffff;
                    border: 1px solid #e2e8f0;
                    border-radius: 14px;
                    padding: 1.5rem 2rem;
                    box-shadow: 0 20px 25px -5px rgba(15, 23, 42, 0.15);
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 0.75rem;
                    min-width: 220px;
                    text-align: center;
                }
                .logout-spinner {
                    width: 36px;
                    height: 36px;
                    border: 3.5px solid #e2e8f0;
                    border-top-color: #2563eb;
                    border-radius: 50%;
                    animation: aweLogoutSpin 0.75s linear infinite;
                }
                .logout-loader-text {
                    font-size: 0.92rem;
                    font-weight: 700;
                    color: #0f172a;
                    margin: 0;
                }
                .logout-loader-sub {
                    font-size: 0.76rem;
                    color: #64748b;
                    margin: 0;
                }
                @keyframes aweLogoutSpin {
                    to { transform: rotate(360deg); }
                }
            `;
            document.head.appendChild(style);
        }

        overlay = document.createElement('div');
        overlay.id = 'global-logout-loader';
        overlay.setAttribute('role', 'status');
        overlay.setAttribute('aria-live', 'assertive');
        overlay.innerHTML = `
            <div class="logout-loader-card">
                <div class="logout-spinner"></div>
                <p class="logout-loader-text" id="logoutLoaderTitle"></p>
                <p class="logout-loader-sub">Ending your session securely…</p>
            </div>
        `;
        document.body.appendChild(overlay);
    }

    const titleEl = document.getElementById('logoutLoaderTitle');
    if (titleEl) titleEl.textContent = message;

    // Trigger fade-in on next frame
    requestAnimationFrame(() => {
        overlay.classList.add('visible');
    });
}

async function refreshAccessToken() {
    if (refreshPromise) return refreshPromise;

    refreshPromise = (async () => {
        const refreshToken = localStorage.getItem('refresh_token');
        if (!refreshToken) throw new Error('No refresh token available.');

        const response = await fetch(`${API_BASE}/api/auth/refresh-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: refreshToken }),
        });

        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.access_token) {
            throw new Error(data?.message || 'Session expired. Please sign in again.');
        }

        localStorage.setItem('access_token', data.access_token);
        if (data.active_role) {
            localStorage.setItem('active_role', data.active_role);
        }
        return data.access_token;
    })();

    try {
        return await refreshPromise;
    } finally {
        refreshPromise = null;
    }
}

async function publicApi(path, options = {}) {
    const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
    };

    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const data = res.status === 204 ? null : await res.json().catch(() => null);

    if (!res.ok) {
        const validationMsg = data?.errors ? Object.values(data.errors).flat().join(', ') : null;
        const error = new Error(validationMsg || data?.message || data?.error || `Request failed (${res.status})`);
        if (data) Object.assign(error, data);
        throw error;
    }

    return data;
}

async function api(path, options = {}) {
    const buildHeaders = (customToken) => {
        const headers = { ...(options.headers || {}) };
        if (!(options.body instanceof FormData) && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        const activeToken = customToken || token();
        if (activeToken) {
            headers.Authorization = `Bearer ${activeToken}`;
        }
        return headers;
    };

    let res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: buildHeaders(),
    });

    if (res.status === 401) {
        try {
            const newAccessToken = await refreshAccessToken();
            res = await fetch(`${API_BASE}${path}`, {
                ...options,
                headers: buildHeaders(newAccessToken),
            });
        } catch (refreshError) {
            await logoutUser('Session expired, redirecting…');
            throw refreshError;
        }
    }

    const data = res.status === 204 ? null : await res.json().catch(() => null);

    if (!res.ok) {
        const validationMsg = data?.errors ? Object.values(data.errors).flat().join(', ') : null;
        throw new Error(validationMsg || data?.message || data?.error || `Request failed (${res.status})`);
    }

    return data;
}

async function logoutUser(loaderMessage = 'Logging out…') {
    if (isLoggingOut) return;
    isLoggingOut = true;

    // Disable logout buttons immediately and update text
    document.querySelectorAll('#logout-btn, .menu-item.logout').forEach((btn) => {
        btn.disabled = true;
        btn.style.opacity = '0.65';
        btn.style.pointerEvents = 'none';
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Logging out…';
    });

    showLogoutLoader(loaderMessage);

    const accessToken = token();
    const refreshToken = localStorage.getItem('refresh_token');
    const minDelay = new Promise((resolve) => setTimeout(resolve, 450));

    try {
        const logoutRequest =
            accessToken && refreshToken
                ? fetch(`${API_BASE}/api/auth/logout`, {
                      method: 'POST',
                      headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${accessToken}`,
                      },
                      body: JSON.stringify({ refresh_token: refreshToken }),
                  })
                : Promise.resolve();

        await Promise.allSettled([logoutRequest, minDelay]);
    } catch (err) {
        console.error('Logout API notice:', err);
    } finally {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('active_role');
        localStorage.removeItem('user_info');
        sessionStorage.clear();
        window.location.href = '../../html/authPages/Login.html';
    }
}

function initProtectedPage(expectedRole, onLoadCallback) {
    const session = enforceRoleAccess(expectedRole);
    if (!session) return null;

    if (session.user) {
        const fullName = `${session.user.first_name || ''} ${session.user.last_name || ''}`.trim();
        const initials = `${session.user.first_name?.[0] || ''}${session.user.last_name?.[0] || ''}`.toUpperCase();

        const nameEl = document.getElementById('headerUserName') || document.getElementById('nav-user-name');
        const roleEl = document.getElementById('headerUserRole') || document.getElementById('nav-role-badge');
        const profileAvatarEl = document.getElementById('profileAvatar');
        const userAvatarEl = document.getElementById('userAvatar');

        if (nameEl) nameEl.textContent = fullName;
        if (roleEl) roleEl.textContent = session.activeRole.toUpperCase();
        if (profileAvatarEl) profileAvatarEl.textContent = initials;
        if (userAvatarEl) userAvatarEl.textContent = initials;
    }

    const logoutBtn = document.getElementById('logout-btn') || document.querySelector('.menu-item.logout');
    if (logoutBtn && !logoutBtn.hasAttribute('data-logout-bound')) {
        logoutBtn.setAttribute('data-logout-bound', 'true');
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            logoutUser();
        });
    }

    if (typeof onLoadCallback === 'function') {
        onLoadCallback(session);
    }

    return session;
}