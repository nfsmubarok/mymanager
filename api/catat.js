// /api/catat untuk shortcut iPhone.
// GET  → daftar dompet dan kategori untuk menu shortcut.
// POST → simpan satu transaksi masuk/keluar hari ini (WIB).
// Token lewat header Authorization: Bearer <token>, scope "catat".
const { supabaseFromEnv, SupabaseError } = require('./_lib/supabase');
const { resolveToken, bearerToken } = require('./_lib/token');
const { CATEGORIES, walletName, walletMenu, validateCatat, successMessage } = require('./_lib/catat');
const { todayWib } = require('./_lib/waktu');

function sendJson(res, status, body) {
    res.status(status);
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
}

function parseBody(raw) {
    if (typeof raw !== 'string') return raw;
    try {
        return JSON.parse(raw);
    } catch (err) {
        return null;
    }
}

function makeCatatHandler(getDb) {
    return async function handler(req, res) {
        if (req.method !== 'GET' && req.method !== 'POST') {
            res.setHeader('Allow', 'GET, POST');
            return sendJson(res, 405, { message: 'Cuma bisa GET atau POST.' });
        }
        const failMessage = req.method === 'POST'
            ? 'Lagi nggak bisa nyimpen, coba lagi nanti.'
            : 'Lagi nggak bisa ambil data, coba lagi nanti.';
        try {
            const db = getDb();
            const headers = req.headers || {};
            const auth = await resolveToken(db, bearerToken(headers.authorization), 'catat');
            if (!auth.ok) return sendJson(res, auth.status, { message: auth.message });

            const user = encodeURIComponent(auth.userId);
            const wallets = await db.select('wallets', `select=*&user_id=eq.${user}`);

            if (req.method === 'GET') {
                const menuDompet = walletMenu(wallets);
                return sendJson(res, 200, {
                    // Daftar nama polos: shortcut cukup Choose from List lalu kirim Selected Item apa adanya.
                    kategori: CATEGORIES.map(c => c.label),
                    dompet: Object.keys(menuDompet),
                    wallets: wallets.map(w => ({ id: w.id, name: walletName(w) })),
                    categories: CATEGORIES,
                    // Format lama (label → nilai), tetap ada untuk shortcut yang sudah dibuat.
                    menuKategori: Object.fromEntries(CATEGORIES.map(c => [c.label, c.value])),
                    menuDompet
                });
            }

            const check = validateCatat(parseBody(req.body), wallets);
            if (!check.ok) return sendJson(res, 400, { message: check.message });

            const v = check.value;
            await db.insert('transactions', {
                type: v.type,
                description: v.description,
                amount: v.amount,
                date: todayWib(),
                category: v.category,
                wallet_id: v.wallet_id,
                note: '',
                user_id: auth.userId
            });
            const wallet = wallets.find(w => String(w.id) === String(v.wallet_id));
            sendJson(res, 201, { message: successMessage({ amount: v.amount, category: v.category, wallet }) });
        } catch (err) {
            if (!(err instanceof SupabaseError)) console.error('catat error:', err);
            sendJson(res, 503, { message: failMessage });
        }
    };
}

module.exports = makeCatatHandler(supabaseFromEnv);
module.exports.makeCatatHandler = makeCatatHandler;
