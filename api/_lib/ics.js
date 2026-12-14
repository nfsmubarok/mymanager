const { todayWib, addDays } = require('./waktu');

const DAYS_BACK = 30;
const DAYS_AHEAD = 180;
const PRIORITY_TEXT = { High: 'tinggi', Medium: 'sedang', Low: 'rendah' };

function priorityText(p) {
    return 'Prioritas ' + (PRIORITY_TEXT[p] || 'sedang');
}

function escapeText(s) {
    return String(s)
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');
}

// Lipat per 75 oktet (RFC 5545 3.1); baris lanjutan diawali satu spasi yang ikut dihitung.
function foldLine(line) {
    const parts = [];
    let current = '';
    let bytes = 0;
    for (const ch of line) {
        const size = Buffer.byteLength(ch, 'utf8');
        if (bytes + size > 75) {
            parts.push(current);
            current = ' ';
            bytes = 1;
        }
        current += ch;
        bytes += size;
    }
    parts.push(current);
    return parts.join('\r\n');
}

function compactDate(dateStr) {
    return dateStr.replace(/-/g, '');
}

function compactTime(time) {
    const [h = '00', m = '00', s = '00'] = String(time || '').split(':');
    return pad2(h) + pad2(m) + pad2(s);
}

function pad2(v) {
    return String(parseInt(v, 10) || 0).padStart(2, '0');
}

function utcStamp(now) {
    return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function alarm(trigger, title) {
    return ['BEGIN:VALARM', `TRIGGER:${trigger}`, 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`, 'END:VALARM'];
}

function scheduleEvent(s, stamp) {
    return [
        'BEGIN:VEVENT',
        `UID:schedule-${s.id}@zen`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Jakarta:${compactDate(s.date)}T${compactTime(s.time)}`,
        'DURATION:PT1H',
        `SUMMARY:${escapeText(s.title || '')}`,
        `DESCRIPTION:${priorityText(s.priority)}`,
        ...alarm('-PT15M', s.title || ''),
        'END:VEVENT'
    ];
}

function taskEvent(t, stamp) {
    const title = `Tugas · ${t.name || ''}`;
    return [
        'BEGIN:VEVENT',
        `UID:task-${t.id}@zen`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compactDate(t.deadline)}`,
        `DTEND;VALUE=DATE:${compactDate(addDays(t.deadline, 1))}`,
        `SUMMARY:${escapeText(title)}`,
        `DESCRIPTION:${priorityText(t.priority)}`,
        ...alarm('PT8H', title),
        'END:VEVENT'
    ];
}

function inRange(dateStr, from, to) {
    return typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dateStr >= from && dateStr <= to;
}

function buildCalendar({ schedules = [], tasks = [], now = new Date() }) {
    const today = todayWib(now);
    const from = addDays(today, -DAYS_BACK);
    const to = addDays(today, DAYS_AHEAD);
    const stamp = utcStamp(now);

    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Zen//Zen Dashboard//ID',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:Zen',
        'X-WR-TIMEZONE:Asia/Jakarta',
        'BEGIN:VTIMEZONE',
        'TZID:Asia/Jakarta',
        'BEGIN:STANDARD',
        'DTSTART:19700101T000000',
        'TZOFFSETFROM:+0700',
        'TZOFFSETTO:+0700',
        'TZNAME:WIB',
        'END:STANDARD',
        'END:VTIMEZONE'
    ];
    for (const s of schedules) {
        if (inRange(s.date, from, to)) lines.push(...scheduleEvent(s, stamp));
    }
    for (const t of tasks) {
        if (!t.completed && inRange(t.deadline, from, to)) lines.push(...taskEvent(t, stamp));
    }
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
}

module.exports = { buildCalendar, escapeText, foldLine };
