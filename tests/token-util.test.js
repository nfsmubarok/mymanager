const test = require('node:test');
const assert = require('node:assert/strict');
const { generateToken, sha256Hex, calendarUrl, replaceToken } = require('../js/token-util');
const { hashToken } = require('../api/_lib/token');

test('generateToken 43 karakter base64url dan acak', () => {
    const a = generateToken();
    const b = generateToken();
    assert.match(a, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(a, b);
});

test('hash di browser sama dengan hash di server', async () => {
    assert.equal(await sha256Hex('abc'), hashToken('abc'));
    const t = generateToken();
    assert.equal(await sha256Hex(t), hashToken(t));
});

function fakeClient({ deleteError = null, insertError = null, delay = 0 } = {}) {
    const calls = [];
    const wait = () => new Promise(r => setTimeout(r, delay));
    return {
        calls,
        from(table) {
            return {
                delete: () => ({ eq: async (col, val) => { calls.push(['delete', table, val]); await wait(); return { error: deleteError }; } }),
                insert: rows => ({ select: async () => {
                    calls.push(['insert', table, rows[0]]);
                    await wait();
                    return insertError ? { data: null, error: insertError } : { data: [{ scope: rows[0].scope, created_at: '2026-12-15T00:00:00Z' }], error: null };
                } })
            };
        }
    };
}

test('replaceToken menyimpan hash, bukan token asli', async () => {
    const client = fakeClient();
    const r = await replaceToken(client, 'catat');
    assert.equal(r.ok, true);
    assert.match(r.token, /^[A-Za-z0-9_-]{43}$/);
    const ins = client.calls.find(c => c[0] === 'insert');
    assert.equal(ins[2].scope, 'catat');
    assert.equal(ins[2].token_hash, hashToken(r.token));
    assert.equal(r.row.scope, 'catat');
});

test('replaceToken: insert gagal setelah delete melaporkan token lama sudah dicabut', async () => {
    const r = await replaceToken(fakeClient({ insertError: { message: 'x' } }), 'kalender');
    assert.deepEqual(r, { ok: false, oldRevoked: true });
});

test('replaceToken: delete gagal berarti token lama masih berlaku', async () => {
    const client = fakeClient({ deleteError: { message: 'x' } });
    const r = await replaceToken(client, 'kalender');
    assert.deepEqual(r, { ok: false, oldRevoked: false });
    assert.ok(!client.calls.some(c => c[0] === 'insert'));
});

test('replaceToken menolak panggilan kedua selagi yang pertama jalan', async () => {
    const client = fakeClient({ delay: 20 });
    const [a, b] = await Promise.all([replaceToken(client, 'catat'), replaceToken(client, 'catat')]);
    assert.equal(a.ok, true);
    assert.deepEqual(b, { ok: false, busy: true });
    assert.equal(client.calls.filter(c => c[0] === 'insert').length, 1);
    assert.equal((await replaceToken(client, 'catat')).ok, true, 'setelah selesai boleh lagi');
});

test('calendarUrl pakai webcal dan meng-encode token', () => {
    assert.equal(
        calendarUrl('zenmanager-hazel.vercel.app', 'a+b'),
        'webcal://zenmanager-hazel.vercel.app/api/kalender?token=a%2Bb'
    );
});
