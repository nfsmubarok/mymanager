// Akses Supabase dari server lewat REST, pakai secret key. Jangan pernah dipakai di browser.
const SUPABASE_URL = 'https://pbvjxiyijesakcnywgdv.supabase.co';

class SupabaseError extends Error {
    constructor(status, message) {
        super(message || `Supabase error ${status}`);
        this.name = 'SupabaseError';
        this.status = status;
    }
}

function createSupabase({ url, key, fetchImpl = fetch }) {
    const headers = { apikey: key, 'Content-Type': 'application/json' };

    async function request(path, init = {}) {
        let res;
        try {
            res = await fetchImpl(url + path, { ...init, headers: { ...headers, ...(init.headers || {}) } });
        } catch (err) {
            throw new SupabaseError(503, err.message);
        }
        if (!res.ok) throw new SupabaseError(res.status);
        return res.json();
    }

    return {
        select(table, query) {
            return request(`/rest/v1/${table}?${query}`);
        },
        async insert(table, row) {
            const rows = await request(`/rest/v1/${table}`, {
                method: 'POST',
                headers: { Prefer: 'return=representation' },
                body: JSON.stringify(row)
            });
            return Array.isArray(rows) ? rows[0] : rows;
        },
        async getUserEmail(userId) {
            const user = await request(`/auth/v1/admin/users/${encodeURIComponent(userId)}`);
            return (user && user.email) || null;
        }
    };
}

function supabaseFromEnv() {
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!key) throw new SupabaseError(503, 'SUPABASE_SECRET_KEY belum diisi');
    return createSupabase({ url: SUPABASE_URL, key });
}

module.exports = { createSupabase, supabaseFromEnv, SupabaseError, SUPABASE_URL };
