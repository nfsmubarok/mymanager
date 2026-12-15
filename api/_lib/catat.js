// Kategori sama dengan opsi tx-category di index.html.
const CATEGORIES = [
    { value: 'Food & Drinks', label: 'Makan & minum' },
    { value: 'Transport', label: 'Transport' },
    { value: 'Salary', label: 'Gaji' },
    { value: 'Entertainment', label: 'Hiburan' },
    { value: 'Shopping', label: 'Belanja' },
    { value: 'Other', label: 'Lainnya' }
];

const MAX_AMOUNT = 1000000000000;
const MAX_DESCRIPTION = 200;

function walletName(row) {
    return row.nama || row.name || 'Dompet';
}

function categoryLabel(value) {
    const found = CATEGORIES.find(c => c.value === value);
    return found ? found.label : value;
}

function parseAmount(raw) {
    let n = null;
    if (typeof raw === 'number' && Number.isInteger(raw)) n = raw;
    else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) n = Number(raw.trim());
    return n !== null && n >= 1 && n <= MAX_AMOUNT ? n : null;
}

function fail(message) {
    return { ok: false, message };
}

function validateCatat(body, wallets) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Datanya nggak kebaca.');
    if (body.type !== 'expense' && body.type !== 'income') return fail('Jenisnya harus uang masuk atau keluar.');

    const amount = parseAmount(body.amount);
    if (amount === null) return fail('Nominalnya harus angka bulat lebih dari 0.');

    const category = findCategory(body.category);
    if (!category) return fail('Kategorinya nggak dikenal.');

    const wallet = findWallet(wallets || [], body.wallet_id);
    if (!wallet) return fail('Dompetnya nggak ketemu.');

    const desc = typeof body.description === 'string' ? body.description.trim().slice(0, MAX_DESCRIPTION) : '';

    return {
        ok: true,
        value: {
            type: body.type,
            amount,
            category: category.value,
            wallet_id: wallet.id,
            description: desc || category.label
        }
    };
}

function norm(s) {
    return String(s).trim().toLowerCase();
}

// Kategori boleh dikirim sebagai nilai ("Food & Drinks") atau label menu ("Makan & minum").
function findCategory(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    return CATEGORIES.find(c => c.value === raw)
        || CATEGORIES.find(c => norm(c.value) === norm(raw) || norm(c.label) === norm(raw))
        || null;
}

// Nama dompet kembar diberi nomor supaya tidak saling menimpa di menu.
function walletMenu(wallets) {
    const menu = {};
    for (const w of wallets) {
        const base = walletName(w);
        let key = base;
        for (let n = 2; key in menu; n++) key = `${base} (${n})`;
        menu[key] = w.id;
    }
    return menu;
}

// Dompet boleh dikirim sebagai ID atau nama menu ("BCA", "BCA (2)"); hanya dompet milik user.
function findWallet(wallets, raw) {
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    const byId = wallets.find(w => String(w.id) === String(raw));
    if (byId) return byId;
    const menu = walletMenu(wallets);
    const key = Object.keys(menu).find(k => norm(k) === norm(raw));
    return key ? wallets.find(w => w.id === menu[key]) : null;
}

function formatRupiah(n) {
    return 'Rp' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function successMessage({ amount, category, wallet }) {
    return `Tersimpan: ${formatRupiah(amount)} · ${categoryLabel(category)} · ${walletName(wallet)}`;
}

module.exports = { CATEGORIES, walletName, walletMenu, validateCatat, formatRupiah, successMessage };
