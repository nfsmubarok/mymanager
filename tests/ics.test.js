const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCalendar, escapeText, foldLine } = require('../api/_lib/ics');

const now = new Date('2026-12-15T03:00:00Z');

function sched(over) {
    return { id: 7, title: 'Rapat', date: '2026-12-16', time: '12:20:00', priority: 'High', ...over };
}
function task(over) {
    return { id: 3, name: 'Laporan', deadline: '2026-12-20', priority: 'Low', completed: false, ...over };
}
function cal(schedules = [], tasks = []) {
    return buildCalendar({ schedules, tasks, now });
}
function unfold(text) {
    return text.replace(/\r\n /g, '');
}

test('kerangka kalender lengkap dengan CRLF dan zona WIB', () => {
    const out = cal();
    assert.ok(out.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(out.endsWith('END:VCALENDAR\r\n'));
    assert.ok(!/[^\r]\n/.test(out), 'setiap baris harus diakhiri CRLF');
    assert.ok(out.includes('X-WR-CALNAME:Zen\r\n'));
    assert.ok(out.includes('X-WR-TIMEZONE:Asia/Jakarta\r\n'));
    assert.ok(out.includes('BEGIN:VTIMEZONE\r\nTZID:Asia/Jakarta\r\n'));
    assert.ok(out.includes('TZOFFSETTO:+0700\r\n'));
});

test('jadwal jadi event 1 jam dengan alarm 15 menit', () => {
    const out = unfold(cal([sched()]));
    assert.ok(out.includes('UID:schedule-7@zen\r\n'));
    assert.ok(out.includes('DTSTART;TZID=Asia/Jakarta:20261216T122000\r\n'));
    assert.ok(out.includes('DURATION:PT1H\r\n'));
    assert.ok(out.includes('SUMMARY:Rapat\r\n'));
    assert.ok(out.includes('DESCRIPTION:Prioritas tinggi\r\n'));
    assert.ok(out.includes('BEGIN:VALARM\r\n'));
    assert.ok(out.includes('TRIGGER:-PT15M\r\n'));
});

test('format jam tanpa detik dan jam kosong', () => {
    assert.ok(cal([sched({ time: '09:05' })]).includes('DTSTART;TZID=Asia/Jakarta:20261216T090500'));
    assert.ok(cal([sched({ time: null })]).includes('DTSTART;TZID=Asia/Jakarta:20261216T000000'));
});

test('prioritas tidak dikenal dianggap sedang', () => {
    assert.ok(cal([sched({ priority: 'Aneh' })]).includes('DESCRIPTION:Prioritas sedang'));
});

test('tugas jadi event seharian dengan alarm jam 08.00', () => {
    const out = unfold(cal([], [task()]));
    assert.ok(out.includes('UID:task-3@zen\r\n'));
    assert.ok(out.includes('DTSTART;VALUE=DATE:20261220\r\n'));
    assert.ok(out.includes('DTEND;VALUE=DATE:20261221\r\n'));
    assert.ok(out.includes('SUMMARY:Tugas · Laporan\r\n'));
    assert.ok(out.includes('DESCRIPTION:Prioritas rendah\r\n'));
    assert.ok(out.includes('TRIGGER:PT8H\r\n'));
});

test('tugas selesai tidak masuk feed', () => {
    assert.ok(!cal([], [task({ completed: true })]).includes('task-3@zen'));
});

test('rentang 30 hari ke belakang sampai 180 hari ke depan', () => {
    const s = cal([
        sched({ id: 1, date: '2026-11-15' }),
        sched({ id: 2, date: '2026-11-14' }),
        sched({ id: 3, date: '2027-06-13' }),
        sched({ id: 4, date: '2027-06-14' })
    ]);
    assert.ok(s.includes('schedule-1@zen'));
    assert.ok(!s.includes('schedule-2@zen'));
    assert.ok(s.includes('schedule-3@zen'));
    assert.ok(!s.includes('schedule-4@zen'));

    const t = cal([], [
        task({ id: 1, deadline: '2026-11-15' }),
        task({ id: 2, deadline: '2026-11-14' }),
        task({ id: 3, deadline: '2027-06-13' }),
        task({ id: 4, deadline: '2027-06-14' })
    ]);
    assert.ok(t.includes('task-1@zen'));
    assert.ok(!t.includes('task-2@zen'));
    assert.ok(t.includes('task-3@zen'));
    assert.ok(!t.includes('task-4@zen'));
});

test('escapeText sesuai RFC 5545', () => {
    assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

test('foldLine tidak memotong karakter multi-byte', () => {
    const line = 'SUMMARY:' + '祭'.repeat(40);
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) {
        assert.ok(Buffer.byteLength(part, 'utf8') <= 75, `baris terlalu panjang: ${part}`);
    }
    assert.ok(folded.split('\r\n').slice(1).every(p => p.startsWith(' ')));
    assert.equal(folded.replace(/\r\n /g, ''), line);
});

test('judul dengan koma, baris baru, dan emoji tetap utuh setelah unfold', () => {
    const out = unfold(cal([sched({ title: 'Makan, ngopi;\nlanjut 🍜' })]));
    assert.ok(out.includes('SUMMARY:Makan\\, ngopi\\;\\nlanjut 🍜\r\n'));
});

test('tepat satu DTSTAMP per event dari now', () => {
    const out = cal([sched()], [task()]);
    const events = out.split('BEGIN:VEVENT').slice(1);
    assert.equal(events.length, 2);
    for (const ev of events) {
        const stamps = ev.match(/DTSTAMP:\d{8}T\d{6}Z/g) || [];
        assert.equal(stamps.length, 1);
        assert.equal(stamps[0], 'DTSTAMP:20261215T030000Z');
    }
});
