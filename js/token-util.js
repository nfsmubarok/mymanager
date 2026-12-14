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

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { generateToken, sha256Hex, calendarUrl };
}
