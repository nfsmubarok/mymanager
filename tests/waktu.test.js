const test = require('node:test');
const assert = require('node:assert/strict');
const { todayWib, addDays } = require('../api/_lib/waktu');

test('todayWib pakai tanggal WIB, bukan UTC', () => {
    assert.equal(todayWib(new Date('2026-12-14T17:30:00Z')), '2026-12-15');
    assert.equal(todayWib(new Date('2026-12-15T16:59:00Z')), '2026-12-15');
});

test('addDays melewati batas bulan dan tahun', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});
