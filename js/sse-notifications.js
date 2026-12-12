(function () {
    const API_BASE =
        window.API_BASE_URL ||
        (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'
            ? 'http://localhost:3000'
            : '');

    let eventSource = null;
    let reconnectTimer = null;
    let reconnectDelay = 2000;
    let currentNotifications = [];
    let unreadCount = 0;

    function getAccessToken() {
        return (
            localStorage.getItem('access_token') ||
            localStorage.getItem('accessToken') ||
            localStorage.getItem('token') ||
            sessionStorage.getItem('access_token') ||
            sessionStorage.getItem('accessToken') ||
            ''
        );
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function showSseToast(notif) {
        const region = document.getElementById('toastRegion');
        if (!region) return;
        const el = document.createElement('div');
        el.className = 'toast' + (notif.type === 'error' || notif.type === 'warning' ? ' error' : '');
        el.textContent = notif.title ? `${notif.title}: ${notif.message}` : notif.message;
        region.appendChild(el);
        setTimeout(() => el.remove(), 4500);
    }

    function dispatchUpdated() {
        window.dispatchEvent(
            new CustomEvent('notifications-updated', {
                detail: {
                    notifications: currentNotifications,
                    unreadCount,
                },
            })
        );
    }

    function renderNotificationUI() {
        const countEl = document.getElementById('notif-count');
        const listEl = document.getElementById('notif-list');

        if (countEl) {
            countEl.textContent = unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : '';
            countEl.style.display = unreadCount > 0 ? 'inline-flex' : 'none';
        }

        if (!listEl) return;

        if (!Array.isArray(currentNotifications) || currentNotifications.length === 0) {
            listEl.innerHTML = `<li class="notif-empty" style="padding:12px;color:#64748b;font-size:0.78rem;text-align:center;">No notifications yet</li>`;
            return;
        }

        listEl.innerHTML = currentNotifications
            .slice(0, 5)
            .map((n) => {
                const isUnread = !n.is_read;
                const timeStr = n.created_at
                    ? new Date(n.created_at).toLocaleTimeString('en-PH', {
                        timeZone: 'Asia/Manila',
                        hour: '2-digit',
                        minute: '2-digit',
                    })
                    : '';
     
                return `
                    <li class="notif-item${isUnread ? ' unread' : ''}" data-notif-id="${n.id}"
                        style="padding:10px 12px;border-bottom:1px solid #f1f5f9;cursor:pointer;background:${isUnread ? '#eff6ff' : '#ffffff'};">
                        <strong style="font-size:0.78rem;color:#0f172a;">${escapeHtml(n.title || 'Update')}</strong>
                        <p style="margin:4px 0 0;font-size:0.74rem;color:#475569;line-height:1.35;">${escapeHtml(n.message || '')}</p>
                        <div style="text-align:right;"><span style="font-size:0.68rem;color:#64748b;white-space:nowrap;text-align:right">${escapeHtml(timeStr)}</span></div>
                    </li>
                `;
            })
            .join('');

        listEl.querySelectorAll('li[data-notif-id]').forEach((li) => {
            li.addEventListener('click', async () => {
                const id = Number(li.dataset.notifId);
                const target = currentNotifications.find((item) => Number(item.id) === id);
                if (!target || target.is_read) return;

                try {
                    if (typeof api === 'function') {
                        await api(`/api/notifications/${id}/read`, { method: 'PATCH' });
                    }
                    target.is_read = true;
                    unreadCount = Math.max(0, unreadCount - 1);
                    renderNotificationUI();
                    dispatchUpdated();
                } catch (_) {
                    // Ignore single-item read failure
                }
            });
        });
    }

    window.syncNotificationStore = function syncNotificationStore(items, nextUnreadCount) {
        currentNotifications = Array.isArray(items) ? items : [];
        unreadCount =
            typeof nextUnreadCount === 'number'
                ? nextUnreadCount
                : currentNotifications.filter((n) => !n.is_read).length;
        renderNotificationUI();
    };

    window.markAllAsRead = async function markAllAsRead() {
        try {
            if (typeof api === 'function') {
                await api('/api/notifications/read-all', { method: 'PATCH' });
            }
            currentNotifications = currentNotifications.map((n) => ({ ...n, is_read: true }));
            unreadCount = 0;
            renderNotificationUI();
            dispatchUpdated();
        } catch (_) {
            // Ignore error
        }
    };

    async function fetchInitialNotifications() {
        if (typeof api !== 'function' || !getAccessToken()) return;
        try {
            const res = await api('/api/notifications?limit=20');
            const list = res?.data ?? res?.notifications ?? [];
            currentNotifications = Array.isArray(list) ? list : [];
            unreadCount =
                typeof res?.unreadCount === 'number'
                    ? res.unreadCount
                    : currentNotifications.filter((n) => !n.is_read).length;
            renderNotificationUI();
            dispatchUpdated();
        } catch (_) {
            // User may not be logged in yet
        }
    }

    function connectSse() {
        const token = getAccessToken();
        if (!token) return;

        if (eventSource) {
            eventSource.close();
            eventSource = null;
        }

        const streamUrl = `${API_BASE}/api/notifications/stream?token=${encodeURIComponent(token)}`;
        eventSource = new EventSource(streamUrl);

        eventSource.addEventListener('connected', () => {
            reconnectDelay = 2000;
        });

        eventSource.addEventListener('notification', (event) => {
            try {
                const payload = JSON.parse(event.data);
                const notif = payload.notification || payload;
                if (!notif || !notif.id) return;

                const exists = currentNotifications.some((n) => Number(n.id) === Number(notif.id));
                if (!exists) {
                    currentNotifications.unshift(notif);
                    if (!notif.is_read) {
                        unreadCount += 1;
                    }
                }
                renderNotificationUI();
                showSseToast(notif);
                dispatchUpdated();
            } catch (_) {
                // Malformed event payload
            }
        });

        eventSource.onerror = () => {
            if (eventSource) {
                eventSource.close();
                eventSource = null;
            }
            if (!getAccessToken()) return;
            clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
                reconnectDelay = Math.min(30000, reconnectDelay * 1.5);
                connectSse();
            }, reconnectDelay);
        };
    }

    document.addEventListener('DOMContentLoaded', () => {
        fetchInitialNotifications();
        connectSse();
    });

    window.addEventListener('beforeunload', () => {
        clearTimeout(reconnectTimer);
        if (eventSource) eventSource.close();
    });
})();