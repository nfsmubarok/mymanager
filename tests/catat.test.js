const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES, walletName, walletMenu, validateCatat, formatRupiah, successMessage } = require('../api/_lib/catat');

const wallets = [{ id: 'w1', nama: 'BCA' }];
const valid = { type: 'expense', amount: 25000, category: 'Food & Drinks', wallet_id: 'w1', description: 'Bakso' };

function check(over) {
    return validateCatat({ ...valid, ...over }, wallets);
}

test('daftar kategori sesuai form Zen', () => {
    assert.deepEqual(CATEGORIES.map(c => c.value), ['Food & Drinks', 'Transport', 'Salary', 'Entertainment', 'Shopping', 'Other']);
    assert.deepEqual(CATEGORIES.map(c => c.label), ['Makan & minum', 'Transport', 'Gaji', 'Hiburan', 'Belanja', 'Lainnya']);
});

test('body valid diterima', () => {
    const r = check({});
    assert.equal(r.ok, true);
    assert.equal(r.value.amount, 25000);
    assert.equal(r.value.description, 'Bakso');
    assert.equal(r.value.type, 'expense');
    assert.equal(r.value.category, 'Food & Drinks');
    assert.equal(r.value.wallet_id, 'w1');
});

test('nominal string angka diterima', () => {
    const r = check({ amount: '25000' });
    assert.equal(r.ok, true);
    assert.equal(r.value.amount, 25000);
});

test('nominal tidak valid ditolak', () => {
    for (const amount of ['25.000', '25000.5', 0, -5, 'abc', 1000000000001, 25.5, undefined]) {
        const r = check({ amount });
        assert.equal(r.ok, false, `harusnya ditolak: ${amount}`);
        assert.equal(r.message, 'Nominalnya harus angka bulat lebih dari 0.');
    }
});

test('nominal maksimal 1 triliun', () => {
    assert.equal(check({ amount: 1000000000000 }).ok, true);
});

test('jenis selain masuk/keluar ditolak', () => {
    assert.equal(check({ type: 'transfer' }).message, 'Jenisnya harus uang masuk atau keluar.');
});

test('kategori tidak dikenal ditolak', () => {
    assert.equal(check({ category: 'Makan' }).message, 'Kategorinya nggak dikenal.');
});

test('dompet bukan milik user ditolak', () => {
    assert.equal(check({ wallet_id: 'w9' }).message, 'Dompetnya nggak ketemu.');
});

test('kategori boleh dikirim pakai label menu', () => {
    const r = check({ category: 'Makan & minum' });
    assert.equal(r.ok, true);
    assert.equal(r.value.category, 'Food & Drinks');
    assert.equal(check({ category: '  makan & MINUM ' }).value.category, 'Food & Drinks');
    assert.equal(check({ category: 'Gaji' }).value.category, 'Salary');
});

test('dompet boleh dikirim pakai nama menu', () => {
    const many = [{ id: 'w1', nama: 'BCA' }, { id: 'w2', nama: 'BCA' }, { id: 'w3', name: 'Cash' }];
    assert.equal(validateCatat({ ...valid, wallet_id: 'BCA' }, many).value.wallet_id, 'w1');
    assert.equal(validateCatat({ ...valid, wallet_id: 'BCA (2)' }, many).value.wallet_id, 'w2');
    assert.equal(validateCatat({ ...valid, wallet_id: ' cash ' }, many).value.wallet_id, 'w3');
    assert.equal(validateCatat({ ...valid, wallet_id: 'Mandiri' }, many).message, 'Dompetnya nggak ketemu.');
});

test('walletMenu memberi nomor pada nama kembar', () => {
    assert.deepEqual(walletMenu([{ id: 'w1', nama: 'BCA' }, { id: 'w2', nama: 'BCA' }, { id: 'w3', name: 'Cash' }]),
        { 'BCA': 'w1', 'BCA (2)': 'w2', 'Cash': 'w3' });
});

test('keterangan kosong jadi label kategori', () => {
    assert.equal(check({ description: '' }).value.description, 'Makan & minum');
    assert.equal(check({ description: '   ' }).value.description, 'Makan & minum');
    const noDesc = { ...valid };
    delete noDesc.description;
    assert.equal(validateCatat(noDesc, wallets).value.description, 'Makan & minum');
});

test('keterangan dipangkas dan maksimal 200 karakter', () => {
    assert.equal(check({ description: 'x'.repeat(250) }).value.description.length, 200);
    assert.equal(check({ description: '  Bakso  ' }).value.description, 'Bakso');
});

test('body bukan objek ditolak', () => {
    for (const body of [null, 'halo', undefined]) {
        const r = validateCatat(body, wallets);
        assert.equal(r.ok, false);
        assert.equal(r.message, 'Datanya nggak kebaca.');
    }
});

test('formatRupiah pakai titik ribuan', () => {
    assert.equal(formatRupiah(1500000), 'Rp1.500.000');
    assert.equal(formatRupiah(25000), 'Rp25.000');
    assert.equal(formatRupiah(500), 'Rp500');
});

test('successMessage', () => {
    assert.equal(
        successMessage({ amount: 25000, category: 'Food & Drinks', wallet: { id: 'w1', nama: 'BCA' } }),
        'Tersimpan: Rp25.000 · Makan & minum · BCA'
    );
});

test('walletName dengan fallback', () => {
    assert.equal(walletName({ nama: 'BCA' }), 'BCA');
    assert.equal(walletName({ name: 'Cash' }), 'Cash');
    assert.equal(walletName({}), 'Dompet');
});
