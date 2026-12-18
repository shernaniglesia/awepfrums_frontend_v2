const notifState = {
    items: [],
    unreadCount: 0,
    status: '',
    type: '',
    search: '',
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

function formatManilaDateTime(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleString('en-PH', {
        timeZone: 'Asia/Manila',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function syncHeaderBadge(unreadCount) {
    const countEl = $('notif-count');
    if (countEl) {
        countEl.textContent = unreadCount > 0 ? String(unreadCount) : '';
        countEl.style.display = unreadCount > 0 ? 'inline-flex' : 'none';
    }
    window.dispatchEvent(
        new CustomEvent('notifications-updated', { detail: { unreadCount } })
    );
}

async function loadNotifications() {
    try {
        const params = new URLSearchParams({
            ...(notifState.status && { status: notifState.status }),
            ...(notifState.type && { type: notifState.type }),
            ...(notifState.search && { search: notifState.search }),
        });
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await api(`/api/notifications${query}`);

        notifState.items = res.data || [];
        notifState.unreadCount = Number(res.unreadCount ?? 0);

        syncHeaderBadge(notifState.unreadCount);
        renderNotificationsFeed();
    } catch (err) {
        toast(err.message || 'Failed to load notifications.', true);
        $('notifFeed').innerHTML = `<div class="notif-empty" style="color:var(--danger);">Unable to load notifications.</div>`;
    }
}

function renderNotificationsFeed() {
    const feed = $('notifFeed');
    const items = notifState.items;

    $('unreadBadge').innerHTML = `<i class="fas fa-bell"></i> ${notifState.unreadCount} Unread`;
    $('notifCountText').textContent = `Showing ${items.length} notification(s)`;
    $('markAllReadBtn').disabled = notifState.unreadCount === 0;

    if (items.length === 0) {
        feed.innerHTML = `<div class="notif-empty">No notifications match your current filter.</div>`;
        return;
    }

    feed.innerHTML = items
        .map((n) => {
            const isUnread = !n.is_read;
            const typeLabel = String(n.type || 'general').replace(/_/g, ' ').toUpperCase();
            return `
                <article class="notif-item-card${isUnread ? ' unread' : ''}" data-id="${n.id}">
                    <div class="notif-item-main">
                        <div class="notif-item-top">
                            <h4 class="notif-item-title">${escapeHtml(n.title)}</h4>
                            <span class="chip">${escapeHtml(typeLabel)}</span>
                            ${isUnread ? '<span class="status restricted">UNREAD</span>' : '<span class="status active">READ</span>'}
                        </div>
                        <p class="notif-item-msg">${escapeHtml(n.message)}</p>
                        <span class="notif-item-time"><i class="far fa-clock"></i> ${escapeHtml(formatManilaDateTime(n.created_at))}</span>
                    </div>
                    <div class="notif-item-actions">
                        ${isUnread
                    ? `<button type="button" class="mainContentButton primary" data-action="read" data-id="${n.id}">Mark Read</button>`
                    : ''
                }
                        <button type="button" class="mainContentButton danger" data-action="delete" data-id="${n.id}" title="Delete notification">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </article>
            `;
        })
        .join('');
}

async function handleMarkAllRead() {
    const btn = $('markAllReadBtn');
    btn.disabled = true;
    try {
        await api('/api/notifications/read-all', { method: 'PATCH' });
        toast('All notifications marked as read.');
        await loadNotifications();
    } catch (err) {
        toast(err.message || 'Failed to mark all as read.', true);
        btn.disabled = false;
    }
}

initProtectedPage('instructor', () => {
    $('refreshNotifBtn').onclick = () => loadNotifications();
    $('markAllReadBtn').onclick = handleMarkAllRead;

    if ($('dropdownMarkAllBtn')) {
        $('dropdownMarkAllBtn').onclick = handleMarkAllRead;
    }

    $('searchNotifInput').oninput = (e) => {
        notifState.search = e.target.value.trim();
        loadNotifications();
    };

    $('statusNotifFilter').onchange = (e) => {
        notifState.status = e.target.value;
        loadNotifications();
    };

    $('typeNotifFilter').onchange = (e) => {
        notifState.type = e.target.value;
        loadNotifications();
    };

    $('resetNotifFiltersBtn').onclick = () => {
        notifState.status = '';
        notifState.type = '';
        notifState.search = '';
        $('statusNotifFilter').value = '';
        $('typeNotifFilter').value = '';
        $('searchNotifInput').value = '';
        loadNotifications();
    };

    $('notifFeed').onclick = async (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const id = btn.dataset.id;
        const action = btn.dataset.action;

        btn.disabled = true;
        try {
            if (action === 'read') {
                await api(`/api/notifications/${id}/read`, { method: 'PATCH' });
                toast('Notification marked as read.');
            } else if (action === 'delete') {
                await api(`/api/notifications/${id}`, { method: 'DELETE' });
                toast('Notification deleted.');
            }
            await loadNotifications();
        } catch (err) {
            toast(err.message || 'Action failed.', true);
            btn.disabled = false;
        }
    };

    // Refresh automatically if a live SSE event arrives on window
    window.addEventListener('sse-notification', () => {
        loadNotifications();
    });

    loadNotifications();
});