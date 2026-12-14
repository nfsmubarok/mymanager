const test = require('node:test');
const assert = require('node:assert/strict');
const { generateToken, sha256Hex, calendarUrl } = require('../js/token-util');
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

test('calendarUrl pakai webcal dan meng-encode token', () => {
    assert.equal(
        calendarUrl('zenmanager-hazel.vercel.app', 'a+b'),
        'webcal://zenmanager-hazel.vercel.app/api/kalender?token=a%2Bb'
    );
});
