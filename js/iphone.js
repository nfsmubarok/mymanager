// Halaman "Sambungkan iPhone": token pribadi untuk feed kalender dan catat cepat.
// Token asli cuma ada di memori halaman ini dan ditampilkan sekali; Supabase hanya menyimpan hash-nya.
const DEMO_EMAIL = 'demo@zendash.com';
const SCOPES = ['kalender', 'catat'];
let tokenRows = {};
let freshTokens = {};

function panel(scope) {
    return document.querySelector(`.token-panel[data-scope="${scope}"]`);
}

function formatSince(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderPanel(scope) {
    const el = panel(scope);
    if (!el) return;
    clearBusy(el);
    const row = tokenRows[scope];
    const fresh = freshTokens[scope];
    const label = scope === 'kalender' ? 'token kalender' : 'token catat';

    let html = `<p class="token-status">${row
        ? `<span class="token-dot on" aria-hidden="true"></span>Aktif sejak ${esc(formatSince(row.created_at))}`
        : `<span class="token-dot" aria-hidden="true"></span>Belum ada ${label}`}</p>`;

    if (fresh) {
        html += `
            <div class="token-box">
                <code class="token-value">${esc(fresh)}</code>
                <p class="token-warn">Token ini cuma muncul sekali. Simpan sekarang.</p>
                <div class="token-actions">
                    <button type="button" class="btn-small" data-action="token-copy" data-id="${scope}">Salin</button>
                    ${scope === 'kalender'
                        ? `<a class="btn-primary btn" href="${esc(calendarUrl(location.host, fresh))}">Langganan di Kalender Apple</a>`
                        : ''}
                </div>
            </div>`;
    }

    html += row
        ? `<button type="button" class="btn-cancel" data-action="token-reset" data-id="${scope}">Reset ${label}</button>`
        : `<button type="button" class="btn-submit" data-action="token-create" data-id="${scope}">Buat ${label}</button>`;

    el.innerHTML = html;
}

async function loadTokens() {
    SCOPES.forEach(s => showLoading(panel(s), 'Lagi ngecek token...'));
    const { data, error } = await supabaseClient.from('access_tokens').select('scope, created_at');
    if (error) {
        console.error('Token error:', error);
        SCOPES.forEach(s => showError(panel(s), 'Gagal ngecek token.', loadTokens));
        return;
    }
    tokenRows = {};
    (data || []).forEach(r => { tokenRows[r.scope] = r; });
    SCOPES.forEach(renderPanel);
}

async function createToken(scope) {
    const btn = panel(scope).querySelector('[data-action]');
    if (btn) btn.disabled = true;
    try {
        const token = generateToken();
        const token_hash = await sha256Hex(token);
        const del = await supabaseClient.from('access_tokens').delete().eq('scope', scope);
        if (del.error) throw del.error;
        const { data, error } = await supabaseClient.from('access_tokens')
            .insert([{ scope, token_hash }]).select('scope, created_at');
        if (error) throw error;
        tokenRows[scope] = data && data[0] ? data[0] : { scope, created_at: new Date().toISOString() };
        freshTokens[scope] = token;
        renderPanel(scope);
        showToast('Token dibuat. Salin sebelum pindah halaman.');
    } catch (err) {
        console.error('Create token error:', err);
        showToast('Gagal bikin token. Coba lagi bentar.', true);
        if (btn) btn.disabled = false;
    }
}

function resetToken(scope) {
    customConfirm('Token lama langsung nggak berlaku. Lanjut?', () => createToken(scope));
}

async function copyToken(scope) {
    try {
        await navigator.clipboard.writeText(freshTokens[scope]);
        showToast('Token disalin.');
    } catch (err) {
        showToast('Gagal nyalin. Tahan teks tokennya lalu salin manual.', true);
    }
}

function showDemoNotice() {
    ['card-kalender', 'card-catat'].forEach(id => {
        const body = document.querySelector(`#${id} .card-body`);
        if (body) body.innerHTML = '<p class="state">Fitur ini cuma buat akun pribadi.</p>';
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    document.querySelectorAll('.endpoint').forEach(el => { el.textContent = `https://${location.host}/api/catat`; });
    onAction('main', {
        'token-create': scope => createToken(scope),
        'token-reset': scope => resetToken(scope),
        'token-copy': scope => copyToken(scope)
    });
    if (!(await requireAuth())) return;
    const user = await getCurrentUser();
    if (user && user.email === DEMO_EMAIL) { showDemoNotice(); return; }
    loadTokens();
});
