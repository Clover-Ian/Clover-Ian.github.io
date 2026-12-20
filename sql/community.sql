-- IYS Community: shared posts, comments, likes and media
-- Run this whole file once in Supabase → SQL Editor.
-- The site only has the public publishable key, so this migration is the
-- one step that must be applied from the Supabase dashboard.

-- ---------- Posts ----------
create table if not exists public.community_posts (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    title       text not null check (char_length(trim(title)) between 1 and 90),
    body        text not null default '' check (char_length(body) <= 3000),
    topic       text not null default 'Small talk' check (char_length(trim(topic)) between 1 and 24),
    media_path  text,
    media_type  text,
    created_at  timestamptz not null default now()
);

create index if not exists community_posts_created_idx
    on public.community_posts (created_at desc);

-- ---------- Comments ----------
create table if not exists public.community_comments (
    id          uuid primary key default gen_random_uuid(),
    post_id     uuid not null references public.community_posts (id) on delete cascade,
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    body        text not null check (char_length(trim(body)) between 1 and 400),
    created_at  timestamptz not null default now()
);

create index if not exists community_comments_post_idx
    on public.community_comments (post_id, created_at);

-- ---------- Likes (one per user/post) ----------
create table if not exists public.community_likes (
    post_id     uuid not null references public.community_posts (id) on delete cascade,
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    created_at  timestamptz not null default now(),
    primary key (post_id, user_id)
);

create index if not exists community_likes_post_idx
    on public.community_likes (post_id);

-- ---------- Row level security ----------
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_likes enable row level security;

-- Everyone can read the public feed.
drop policy if exists "community posts read" on public.community_posts;
create policy "community posts read"
    on public.community_posts for select
    using (true);

drop policy if exists "community posts insert own" on public.community_posts;
create policy "community posts insert own"
    on public.community_posts for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists "community posts delete own" on public.community_posts;
create policy "community posts delete own"
    on public.community_posts for delete to authenticated
    using (user_id = auth.uid());

drop policy if exists "community comments read" on public.community_comments;
create policy "community comments read"
    on public.community_comments for select
    using (true);

drop policy if exists "community comments insert own" on public.community_comments;
create policy "community comments insert own"
    on public.community_comments for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists "community comments delete own" on public.community_comments;
create policy "community comments delete own"
    on public.community_comments for delete to authenticated
    using (user_id = auth.uid());

drop policy if exists "community likes read" on public.community_likes;
create policy "community likes read"
    on public.community_likes for select
    using (true);

drop policy if exists "community likes insert own" on public.community_likes;
create policy "community likes insert own"
    on public.community_likes for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists "community likes delete own" on public.community_likes;
create policy "community likes delete own"
    on public.community_likes for delete to authenticated
    using (user_id = auth.uid());

-- API permissions
grant usage on schema public to anon, authenticated;
grant select on public.community_posts, public.community_comments, public.community_likes to anon;
grant select, insert, delete on public.community_posts, public.community_comments, public.community_likes to authenticated;

-- ---------- Media bucket ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('community-media', 'community-media', true, 83886080)
on conflict (id) do update
    set public = true,
        file_size_limit = excluded.file_size_limit;

drop policy if exists "community media read" on storage.objects;
create policy "community media read"
    on storage.objects for select
    using (bucket_id = 'community-media');

-- Only the owner can write under <user-id>/...
drop policy if exists "community media insert own" on storage.objects;
create policy "community media insert own"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'community-media'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "community media update own" on storage.objects;
create policy "community media update own"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'community-media'
        and (storage.foldername(name))[1] = auth.uid()::text
    )
    with check (
        bucket_id = 'community-media'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "community media delete own" on storage.objects;
create policy "community media delete own"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'community-media'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

-- Make the new tables visible to the API right away.
notify pgrst, 'reload schema';
