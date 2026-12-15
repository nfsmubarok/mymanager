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

    if (!CATEGORIES.some(c => c.value === body.category)) return fail('Kategorinya nggak dikenal.');

    const wallet = (wallets || []).find(w => String(w.id) === String(body.wallet_id));
    if (!wallet || body.wallet_id === undefined || body.wallet_id === null) return fail('Dompetnya nggak ketemu.');

    const desc = typeof body.description === 'string' ? body.description.trim().slice(0, MAX_DESCRIPTION) : '';

    return {
        ok: true,
        value: {
            type: body.type,
            amount,
            category: body.category,
            wallet_id: wallet.id,
            description: desc || categoryLabel(body.category)
        }
    };
}

function formatRupiah(n) {
    return 'Rp' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function successMessage({ amount, category, wallet }) {
    return `Tersimpan: ${formatRupiah(amount)} · ${categoryLabel(category)} · ${walletName(wallet)}`;
}

module.exports = { CATEGORIES, walletName, validateCatat, formatRupiah, successMessage };
