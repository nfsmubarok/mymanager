// Token pribadi untuk iPhone. Dipakai di browser (global) dan di tes Node (module.exports).
// Hash harus sama persis dengan hashToken() di api/_lib/token.js: SHA-256 hex dari teks UTF-8.

function generateToken() {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(text) {
    const data = new TextEncoder().encode(text);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function calendarUrl(host, token) {
    return `webcal://${host}/api/kalender?token=${encodeURIComponent(token)}`;
}

// Ganti token satu scope: hapus yang lama, simpan hash yang baru.
// Hasil: { ok: true, token, row } | { ok: false, oldRevoked } | { ok: false, busy: true }.
// oldRevoked = true berarti token lama sudah terhapus walau token baru gagal dibuat.
const tokenBusy = new Set();

async function replaceToken(client, scope) {
    if (tokenBusy.has(scope)) return { ok: false, busy: true };
    tokenBusy.add(scope);
    try {
        const token = generateToken();
        const token_hash = await sha256Hex(token);
        const del = await client.from('access_tokens').delete().eq('scope', scope);
        if (del.error) return { ok: false, oldRevoked: false };
        const ins = await client.from('access_tokens').insert([{ scope, token_hash }]).select('scope, created_at');
        if (ins.error) return { ok: false, oldRevoked: true };
        const row = ins.data && ins.data[0] ? ins.data[0] : { scope, created_at: new Date().toISOString() };
        return { ok: true, token, row };
    } catch (err) {
        return { ok: false, oldRevoked: true };
    } finally {
        tokenBusy.delete(scope);
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { generateToken, sha256Hex, calendarUrl, replaceToken };
}
