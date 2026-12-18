(function (global) {
    const MANILA_TIME_ZONE = 'Asia/Manila';

    const dateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: MANILA_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });

    function getManilaNowParts(rawDate = new Date()) {
        const dateObj = rawDate instanceof Date ? rawDate : new Date(rawDate);
        const parts = dateTimeFormatter.formatToParts(dateObj);
        const getPart = (type) => parts.find((p) => p.type === type)?.value || '00';

        const hourStr = getPart('hour') === '24' ? '00' : getPart('hour');
        const minuteStr = getPart('minute');
        const secondStr = getPart('second');

        const year = Number(getPart('year'));
        const month = Number(getPart('month'));
        const day = Number(getPart('day'));
        const hour = Number(hourStr);
        const minute = Number(minuteStr);
        const second = Number(secondStr);

        const dateStr = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
        const timeStr = `${hourStr}:${minuteStr}:${secondStr}`;
        const hhmmStr = `${hourStr}:${minuteStr}`;
        const minutesOfDay = hour * 60 + minute;

        return {
            year,
            month,
            day,
            hour,
            minute,
            second,
            dateStr,
            timeStr,
            hhmmStr,
            minutesOfDay,
            dateTimeStr: `${dateStr} ${timeStr}`,
            timeZone: MANILA_TIME_ZONE,
        };
    }

    function getManilaTodayStr(rawDate = new Date()) {
        return getManilaNowParts(rawDate).dateStr;
    }

    function getManilaNowTimeStr(rawDate = new Date()) {
        return getManilaNowParts(rawDate).timeStr;
    }

    function getManilaNowDateTimeStr(rawDate = new Date()) {
        return getManilaNowParts(rawDate).dateTimeStr;
    }

    function formatManilaDate(rawDate) {
        if (!rawDate) return '';
        if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
            return rawDate.trim();
        }
        const parsed = new Date(rawDate);
        if (Number.isNaN(parsed.getTime())) return '';
        return getManilaNowParts(parsed).dateStr;
    }

    global.ManilaTime = {
        timeZone: MANILA_TIME_ZONE,
        getNowParts: getManilaNowParts,
        getTodayStr: getManilaTodayStr,
        getNowTimeStr: getManilaNowTimeStr,
        getNowDateTimeStr: getManilaNowDateTimeStr,
        formatDate: formatManilaDate,
    };
})(window);