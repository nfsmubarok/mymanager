-- Token pribadi untuk feed kalender dan catat cepat dari iPhone.
-- Jalankan sekali di Supabase → SQL Editor.

create table if not exists public.access_tokens (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    scope text not null check (scope in ('kalender', 'catat')),
    token_hash text not null unique,
    created_at timestamptz not null default now(),
    unique (user_id, scope)
);

alter table public.access_tokens enable row level security;

create policy "access_tokens_select_own" on public.access_tokens
    for select using (auth.uid() = user_id);

create policy "access_tokens_delete_own" on public.access_tokens
    for delete using (auth.uid() = user_id);

-- Akun demo dipakai bareng semua pengunjung, jadi tidak boleh punya token.
create policy "access_tokens_insert_own_not_demo" on public.access_tokens
    for insert with check (
        auth.uid() = user_id
        and coalesce(auth.jwt() ->> 'email', '') <> 'demo@zendash.com'
    );

-- Tidak ada policy update: reset token = hapus lalu buat baru.
