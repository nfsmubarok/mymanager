// GET /api/kalender?token=… → feed iCalendar untuk Kalender Apple.
// Token lewat query karena Kalender iOS tidak bisa mengirim header.
const { supabaseFromEnv, SupabaseError } = require('./_lib/supabase');
const { resolveToken } = require('./_lib/token');
const { buildCalendar } = require('./_lib/ics');
const { todayWib, addDays } = require('./_lib/waktu');

function sendText(res, status, text) {
    res.status(status);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(text);
}

function makeKalenderHandler(getDb) {
    return async function handler(req, res) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.setHeader('Allow', 'GET');
            return sendText(res, 405, 'Cuma bisa GET.');
        }
        try {
            const db = getDb();
            const auth = await resolveToken(db, req.query && req.query.token, 'kalender');
            if (!auth.ok) return sendText(res, auth.status, auth.message);

            const now = new Date();
            const today = todayWib(now);
            const from = addDays(today, -30);
            const to = addDays(today, 180);
            const user = encodeURIComponent(auth.userId);

            const [schedules, tasks] = await Promise.all([
                db.select('schedules', `select=id,title,date,time,priority&user_id=eq.${user}&date=gte.${from}&date=lte.${to}`),
                db.select('tasks', `select=id,name,deadline,priority,completed&user_id=eq.${user}&completed=eq.false&deadline=gte.${from}&deadline=lte.${to}`)
            ]);

            res.status(200);
            res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
            res.setHeader('Cache-Control', 'private, max-age=300');
            res.send(buildCalendar({ schedules, tasks, now }));
        } catch (err) {
            if (!(err instanceof SupabaseError)) console.error('kalender error:', err);
            sendText(res, 503, 'Lagi nggak bisa ambil data, coba lagi nanti.');
        }
    };
}

module.exports = makeKalenderHandler(supabaseFromEnv);
module.exports.makeKalenderHandler = makeKalenderHandler;
