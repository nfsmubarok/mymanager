const test = require('node:test');
const assert = require('node:assert/strict');
const { makeKalenderHandler } = require('../api/kalender');
const { todayWib, addDays } = require('../api/_lib/waktu');
const { fakeRes, fakeDb, DEMO_EMAIL } = require('./helpers');

function req(query = { token: 'rahasia' }, method = 'GET') {
    return { method, query, headers: {} };
}

async function run(db, r = req()) {
    const res = fakeRes();
    await makeKalenderHandler(() => db)(r, res);
    return res;
}

test('token valid mengembalikan kalender', async () => {
    const db = fakeDb({ tables: { schedules: [{ id: 1, title: 'Rapat', date: todayWib(), time: '10:00:00', priority: 'High' }] } });
    const res = await run(db);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'text/calendar; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'private, max-age=300');
    assert.ok(res.body.startsWith('BEGIN:VCALENDAR'));
    assert.ok(res.body.includes('schedule-1@zen'));
});

test('query jadwal dan tugas difilter per user dan rentang', async () => {
    const db = fakeDb();
    await run(db);
    const today = todayWib();
    const from = addDays(today, -30);
    const to = addDays(today, 180);
    const sch = db.calls.find(c => c.table === 'schedules');
    const tsk = db.calls.find(c => c.table === 'tasks');
    for (const part of ['user_id=eq.u1', `date=gte.${from}`, `date=lte.${to}`]) assert.ok(sch.query.includes(part), part);
    for (const part of ['user_id=eq.u1', 'completed=eq.false', `deadline=gte.${from}`, `deadline=lte.${to}`]) assert.ok(tsk.query.includes(part), part);
});

test('tanpa token ditolak 401', async () => {
    const res = await run(fakeDb(), req({}));
    assert.equal(res.statusCode, 401);
    assert.equal(res.body, 'Tokennya nggak valid.');
});

test('akun demo ditolak 403', async () => {
    const res = await run(fakeDb({ email: DEMO_EMAIL }));
    assert.equal(res.statusCode, 403);
});

test('Supabase gagal jadi 503', async () => {
    const res = await run(fakeDb({ failOn: 'schedules' }));
    assert.equal(res.statusCode, 503);
    assert.equal(res.body, 'Lagi nggak bisa ambil data, coba lagi nanti.');
});

test('env belum diisi juga 503', async () => {
    const res = fakeRes();
    await makeKalenderHandler(() => { const { SupabaseError } = require('../api/_lib/supabase'); throw new SupabaseError(503); })(req(), res);
    assert.equal(res.statusCode, 503);
});

test('method selain GET ditolak 405', async () => {
    const res = await run(fakeDb(), req({ token: 'rahasia' }, 'POST'));
    assert.equal(res.statusCode, 405);
});
