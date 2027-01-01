-- IYS Software Community: stars (likes) and comments on published software.
-- Run this once in Supabase → SQL Editor after software_community.sql.

-- ---------- Stars ----------
create table if not exists public.software_likes (
    submission_id uuid not null references public.software_submissions (id) on delete cascade,
    user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at    timestamptz not null default now(),
    primary key (submission_id, user_id)
);

create index if not exists software_likes_submission_idx
    on public.software_likes (submission_id);

-- ---------- Comments ----------
create table if not exists public.software_comments (
    id            uuid primary key default gen_random_uuid(),
    submission_id uuid not null references public.software_submissions (id) on delete cascade,
    user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
    body          text not null check (char_length(trim(body)) between 1 and 400),
    created_at    timestamptz not null default now()
);

create index if not exists software_comments_submission_idx
    on public.software_comments (submission_id, created_at);

-- ---------- Row level security ----------
alter table public.software_likes enable row level security;
alter table public.software_comments enable row level security;

drop policy if exists "software likes read" on public.software_likes;
create policy "software likes read"
    on public.software_likes for select
    using (
        exists (
            select 1
              from public.software_submissions s
             where s.id = software_likes.submission_id
               and s.status = 'approved'
        )
    );

drop policy if exists "software likes insert own" on public.software_likes;
create policy "software likes insert own"
    on public.software_likes for insert to authenticated
    with check (
        user_id = auth.uid()
        and exists (
            select 1
              from public.software_submissions s
             where s.id = software_likes.submission_id
               and s.status = 'approved'
        )
    );

drop policy if exists "software likes delete own" on public.software_likes;
create policy "software likes delete own"
    on public.software_likes for delete to authenticated
    using (user_id = auth.uid());

drop policy if exists "software comments read" on public.software_comments;
create policy "software comments read"
    on public.software_comments for select
    using (
        exists (
            select 1
              from public.software_submissions s
             where s.id = software_comments.submission_id
               and s.status = 'approved'
        )
    );

drop policy if exists "software comments insert own" on public.software_comments;
create policy "software comments insert own"
    on public.software_comments for insert to authenticated
    with check (
        user_id = auth.uid()
        and exists (
            select 1
              from public.software_submissions s
             where s.id = software_comments.submission_id
               and s.status = 'approved'
        )
    );

drop policy if exists "software comments delete own" on public.software_comments;
create policy "software comments delete own"
    on public.software_comments for delete to authenticated
    using (user_id = auth.uid() or public.is_admin(auth.uid()));

-- API permissions
grant usage on schema public to anon, authenticated;
grant select on public.software_likes, public.software_comments to anon, authenticated;
grant insert, delete on public.software_likes, public.software_comments to authenticated;
