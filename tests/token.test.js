const test = require('node:test');
const assert = require('node:assert/strict');
const { hashToken, resolveToken, bearerToken, DEMO_EMAIL } = require('../api/_lib/token');
const { createSupabase, SupabaseError } = require('../api/_lib/supabase');

const ABC_HASH = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

function fakeDb({ rows = [], email = 'aku@contoh.id' } = {}) {
    const calls = [];
    return {
        calls,
        async select(table, query) { calls.push({ table, query }); return rows; },
        async getUserEmail(id) { calls.push({ email: id }); return email; }
    };
}

test('hashToken SHA-256 hex', () => {
    assert.equal(hashToken('abc'), ABC_HASH);
});

test('token kosong ditolak tanpa menyentuh database', async () => {
    for (const token of [undefined, '', '   ']) {
        const db = fakeDb();
        const r = await resolveToken(db, token, 'catat');
        assert.deepEqual(r, { ok: false, status: 401, message: 'Tokennya nggak valid.' });
        assert.equal(db.calls.length, 0);
    }
});

test('token dipangkas lalu dicari berdasarkan hash dan scope', async () => {
    const db = fakeDb();
    await resolveToken(db, '  abc\n', 'catat');
    assert.equal(db.calls[0].table, 'access_tokens');
    assert.ok(db.calls[0].query.includes(`token_hash=eq.${ABC_HASH}`));
    assert.ok(db.calls[0].query.includes('scope=eq.catat'));
});

test('token tidak ditemukan ditolak', async () => {
    const r = await resolveToken(fakeDb({ rows: [] }), 'abc', 'kalender');
    assert.equal(r.status, 401);
});

test('token milik akun demo ditolak', async () => {
    const r = await resolveToken(fakeDb({ rows: [{ user_id: 'u1' }], email: DEMO_EMAIL }), 'abc', 'catat');
    assert.deepEqual(r, { ok: false, status: 403, message: 'Fitur ini cuma buat akun pribadi.' });
});

test('token valid mengembalikan userId', async () => {
    const r = await resolveToken(fakeDb({ rows: [{ user_id: 'u1' }] }), 'abc', 'catat');
    assert.deepEqual(r, { ok: true, userId: 'u1' });
});

test('bearerToken tidak peka huruf besar/kecil', () => {
    assert.equal(bearerToken('Bearer xyz'), 'xyz');
    assert.equal(bearerToken('bearer xyz'), 'xyz');
    assert.equal(bearerToken(undefined), undefined);
    assert.equal(bearerToken('Basic xyz'), undefined);
});

function fakeFetch(status, body) {
    const calls = [];
    const fn = async (url, init) => {
        calls.push({ url, init });
        return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
    };
    fn.calls = calls;
    return fn;
}

test('createSupabase.select memanggil REST dengan apikey', async () => {
    const f = fakeFetch(200, [{ id: 'w1' }]);
    const db = createSupabase({ url: 'https://x.supabase.co', key: 'sekret', fetchImpl: f });
    const rows = await db.select('wallets', 'user_id=eq.u1');
    assert.deepEqual(rows, [{ id: 'w1' }]);
    assert.equal(f.calls[0].url, 'https://x.supabase.co/rest/v1/wallets?user_id=eq.u1');
    assert.equal(f.calls[0].init.headers.apikey, 'sekret');
});

test('createSupabase.insert mengembalikan baris pertama', async () => {
    const f = fakeFetch(201, [{ id: 't1' }]);
    const db = createSupabase({ url: 'https://x.supabase.co', key: 'sekret', fetchImpl: f });
    assert.deepEqual(await db.insert('transactions', { amount: 1 }), { id: 't1' });
    assert.equal(f.calls[0].init.method, 'POST');
    assert.equal(f.calls[0].init.headers.Prefer, 'return=representation');
    assert.equal(f.calls[0].init.body, JSON.stringify({ amount: 1 }));
});

test('createSupabase.getUserEmail lewat admin API', async () => {
    const f = fakeFetch(200, { id: 'u1', email: 'a@b.c' });
    const db = createSupabase({ url: 'https://x.supabase.co', key: 'sekret', fetchImpl: f });
    assert.equal(await db.getUserEmail('u1'), 'a@b.c');
    assert.equal(f.calls[0].url, 'https://x.supabase.co/auth/v1/admin/users/u1');
});

test('respons non-2xx melempar SupabaseError', async () => {
    const db = createSupabase({ url: 'https://x.supabase.co', key: 'sekret', fetchImpl: fakeFetch(500, {}) });
    await assert.rejects(db.select('wallets', ''), err => err instanceof SupabaseError && err.status === 500);
});
