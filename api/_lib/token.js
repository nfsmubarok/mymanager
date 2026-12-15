const crypto = require('node:crypto');

const DEMO_EMAIL = 'demo@zendash.com';
const INVALID = { ok: false, status: 401, message: 'Tokennya nggak valid.' };
const DEMO = { ok: false, status: 403, message: 'Fitur ini cuma buat akun pribadi.' };

function hashToken(token) {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function bearerToken(headerValue) {
    if (typeof headerValue !== 'string') return undefined;
    const match = headerValue.match(/^\s*bearer\s+(.+)$/i);
    return match ? match[1].trim() : undefined;
}

// Cari pemilik token. Token asli tidak pernah disimpan, yang dicocokkan hanya hash-nya.
async function resolveToken(db, token, scope) {
    const clean = typeof token === 'string' ? token.trim() : '';
    if (!clean) return INVALID;

    const query = [
        'select=user_id',
        `token_hash=eq.${encodeURIComponent(hashToken(clean))}`,
        `scope=eq.${encodeURIComponent(scope)}`,
        'limit=1'
    ].join('&');
    const rows = await db.select('access_tokens', query);
    if (!rows || !rows.length) return INVALID;

    const userId = rows[0].user_id;
    const email = await db.getUserEmail(userId);
    if (email === DEMO_EMAIL) return DEMO;
    return { ok: true, userId };
}

module.exports = { DEMO_EMAIL, hashToken, bearerToken, resolveToken };
