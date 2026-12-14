// Alat bantu tes: res palsu ala Vercel dan Db palsu.
const { hashToken, DEMO_EMAIL } = require('../api/_lib/token');

function fakeRes() {
    const res = {
        statusCode: 200,
        headers: {},
        body: undefined,
        status(code) { res.statusCode = code; return res; },
        setHeader(name, value) { res.headers[name.toLowerCase()] = value; return res; },
        send(body) { res.body = body; return res; },
        json(body) { res.headers['content-type'] = 'application/json; charset=utf-8'; res.body = body; return res; }
    };
    return res;
}

// tables: { nama_tabel: rows[] }. Token 'rahasia' milik user 'u1' untuk scope apa pun.
function fakeDb({ tables = {}, email = 'aku@contoh.id', failOn = null } = {}) {
    const calls = [];
    const { SupabaseError } = require('../api/_lib/supabase');
    return {
        calls,
        async select(table, query) {
            calls.push({ op: 'select', table, query });
            if (failOn === 'select' || failOn === table) throw new SupabaseError(500);
            if (table === 'access_tokens') {
                return query.includes(hashToken('rahasia')) ? [{ user_id: 'u1' }] : [];
            }
            return tables[table] || [];
        },
        async insert(table, row) {
            calls.push({ op: 'insert', table, row });
            if (failOn === 'insert') throw new SupabaseError(500);
            return { id: 'baru', ...row };
        },
        async getUserEmail() { return email; }
    };
}

module.exports = { fakeRes, fakeDb, DEMO_EMAIL };
