// Zen memakai WIB (UTC+7, tanpa DST) untuk semua tanggal.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

function pad(n) {
    return String(n).padStart(2, '0');
}

function toDateStr(d) {
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function todayWib(now = new Date()) {
    return toDateStr(new Date(now.getTime() + WIB_OFFSET_MS));
}

function addDays(dateStr, n) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return toDateStr(new Date(Date.UTC(y, m - 1, d + n)));
}

module.exports = { todayWib, addDays };
