(function initInstructorScheduleRequestBadge() {
    let debounceTimer = null;

    async function refreshPendingRequestBadge() {
        const badge = document.getElementById('navScheduleRequestsBadge');
        if (!badge || typeof api !== 'function') return;

        try {
            const res = await api('/api/schedule-change-requests/my');
            const payload = res?.data || res || {};
            const incoming = Array.isArray(payload.incoming) ? payload.incoming : [];
            const pendingCount = incoming.filter(
                (item) => String(item?.status || 'pending').toLowerCase() === 'pending'
            ).length;

            if (pendingCount > 0) {
                badge.textContent = String(pendingCount);
                badge.style.display = 'inline-block';
            } else {
                badge.textContent = '0';
                badge.style.display = 'none';
            }
        } catch (_) {
            // Keep badge hidden if request fails or user is unauthenticated
        }
    }

    function scheduleBadgeRefresh(delayMs = 150) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(refreshPendingRequestBadge, delayMs);
    }

    window.addEventListener('DOMContentLoaded', () => {
        setTimeout(refreshPendingRequestBadge, 250);
    });

    window.addEventListener('notifications-updated', (event) => {
        const latest = event?.detail?.notifications?.[0];
        const notifType = String(latest?.type || '');
        if (!notifType || notifType.startsWith('schedule_')) {
            scheduleBadgeRefresh(150);
        }
    });

    window.refreshPendingRequestBadge = refreshPendingRequestBadge;
})();