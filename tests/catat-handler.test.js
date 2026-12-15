const test = require('node:test');
const assert = require('node:assert/strict');
const { makeCatatHandler } = require('../api/catat');
const { CATEGORIES } = require('../api/_lib/catat');
const { todayWib } = require('../api/_lib/waktu');
const { fakeRes, fakeDb, DEMO_EMAIL } = require('./helpers');

const wallets = [{ id: 'w1', nama: 'BCA', user_id: 'u1' }];
const body = { type: 'expense', amount: 25000, category: 'Food & Drinks', wallet_id: 'w1', description: 'Bakso' };

function req(method, b, auth = 'Bearer rahasia') {
    return { method, query: {}, headers: auth ? { authorization: auth } : {}, body: b };
}

async function run(db, r) {
    const res = fakeRes();
    await makeCatatHandler(() => db)(r, res);
    return res;
}

test('GET mengembalikan dompet dan kategori', async () => {
    const db = fakeDb({ tables: { wallets } });
    const res = await run(db, req('GET'));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.wallets, [{ id: 'w1', name: 'BCA' }]);
    assert.deepEqual(res.body.categories, CATEGORIES);
    const call = db.calls.find(c => c.table === 'wallets');
    assert.ok(call.query.includes('user_id=eq.u1'));
});

test('GET menyediakan menu label → nilai untuk Choose from List', async () => {
    const db = fakeDb({ tables: { wallets: [{ id: 'w1', nama: 'BCA' }, { id: 'w2', nama: 'BCA' }, { id: 'w3', name: 'Cash' }] } });
    const res = await run(db, req('GET'));
    assert.equal(res.body.menuKategori['Makan & minum'], 'Food & Drinks');
    assert.equal(Object.keys(res.body.menuKategori).length, 6);
    assert.deepEqual(res.body.menuDompet, { 'BCA': 'w1', 'BCA (2)': 'w2', 'Cash': 'w3' });
});

test('GET menyediakan daftar nama sederhana untuk Choose from List', async () => {
    const db = fakeDb({ tables: { wallets: [{ id: 'w1', nama: 'BCA' }, { id: 'w2', nama: 'BCA' }] } });
    const res = await run(db, req('GET'));
    assert.deepEqual(res.body.kategori, ['Makan & minum', 'Transport', 'Gaji', 'Hiburan', 'Belanja', 'Lainnya']);
    assert.deepEqual(res.body.dompet, ['BCA', 'BCA (2)']);
});

test('POST dengan nama kategori dan dompet dari menu', async () => {
    const db = fakeDb({ tables: { wallets } });
    const res = await run(db, req('POST', { ...body, category: 'Makan & minum', wallet_id: 'BCA' }));
    assert.equal(res.statusCode, 201);
    const ins = db.calls.find(c => c.op === 'insert');
    assert.equal(ins.row.category, 'Food & Drinks');
    assert.equal(ins.row.wallet_id, 'w1');
    assert.deepEqual(res.body, { message: 'Tersimpan: Rp25.000 · Makan & minum · BCA' });
});

test('POST valid menyimpan transaksi', async () => {
    const db = fakeDb({ tables: { wallets } });
    const res = await run(db, req('POST', body));
    const ins = db.calls.find(c => c.op === 'insert');
    assert.equal(ins.table, 'transactions');
    assert.deepEqual(ins.row, {
        type: 'expense', description: 'Bakso', amount: 25000, date: todayWib(),
        category: 'Food & Drinks', wallet_id: 'w1', note: '', user_id: 'u1'
    });
    assert.equal(res.statusCode, 201);
    assert.deepEqual(res.body, { message: 'Tersimpan: Rp25.000 · Makan & minum · BCA' });
});

test('POST dengan body string JSON tetap di-parse', async () => {
    const db = fakeDb({ tables: { wallets } });
    const res = await run(db, req('POST', JSON.stringify(body)));
    assert.equal(res.statusCode, 201);
});

test('POST body rusak ditolak 400', async () => {
    const res = await run(fakeDb({ tables: { wallets } }), req('POST', '{rusak'));
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { message: 'Datanya nggak kebaca.' });
});

test('POST dompet orang lain ditolak', async () => {
    const db = fakeDb({ tables: { wallets } });
    const res = await run(db, req('POST', { ...body, wallet_id: 'w-orang-lain' }));
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { message: 'Dompetnya nggak ketemu.' });
    assert.ok(!db.calls.some(c => c.op === 'insert'));
});

test('tanpa header ditolak 401', async () => {
    const res = await run(fakeDb({ tables: { wallets } }), req('GET', undefined, null));
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { message: 'Tokennya nggak valid.' });
});

test('akun demo ditolak 403', async () => {
    const res = await run(fakeDb({ tables: { wallets }, email: DEMO_EMAIL }), req('POST', body));
    assert.equal(res.statusCode, 403);
});

test('insert gagal jadi 503', async () => {
    const res = await run(fakeDb({ tables: { wallets }, failOn: 'insert' }), req('POST', body));
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.body, { message: 'Lagi nggak bisa nyimpen, coba lagi nanti.' });
});

test('method lain ditolak 405', async () => {
    const res = await run(fakeDb({ tables: { wallets } }), req('PUT', body));
    assert.equal(res.statusCode, 405);
});
