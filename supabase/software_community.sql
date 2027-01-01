-- IYS Software Community — submissions, review and private download storage.
-- Run this whole file once in Supabase → SQL Editor.
--
-- The site only ships the public publishable key, so this migration is the one
-- step that has to be applied from the Supabase dashboard. It creates:
--   * public.software_submissions with row-level security
--   * a private software-submissions Storage bucket
--   * Storage policies for icons and installers
--   * reviewer access for the site owner
--
-- Public visitors can read approved submissions only. Signed-in owners can see
-- their own pending/rejected rows. Admins can see and update every row.
-- Stars (likes) and comments are created by software_engagement.sql — run that
-- file too.

create table if not exists public.software_submissions (
    id              uuid primary key default gen_random_uuid(),
    owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
    name            text not null check (char_length(btrim(name)) between 1 and 60),
    intro           text not null check (char_length(btrim(intro)) between 1 and 800),
    tags            text[] not null check (cardinality(tags) between 1 and 5),
    icon_path       text not null,
    download_path   text,
    download_name   text,
    download_size   bigint check (download_size is null or download_size >= 0),
    repo_url        text check (repo_url is null or repo_url ~* '^https?://'),
    status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at      timestamptz not null default now(),
    reviewed_at     timestamptz,
    check (lower(icon_path) ~ '\.(png|jpe?g|webp|gif)$'),
    check (icon_path like (owner_id::text || '/%')),
    check (download_path is null or download_path like (owner_id::text || '/%')),
    check (download_name is null or lower(download_name) ~ '\.(zip|dmg|pkg|exe|msi|apk|appimage|deb|rpm|7z|rar|tar\.gz|tgz|gz|tar)$')
);

create index if not exists software_submissions_status_created_idx
    on public.software_submissions (status, created_at desc);
create index if not exists software_submissions_owner_created_idx
    on public.software_submissions (owner_id, created_at desc);
create index if not exists software_submissions_icon_path_idx
    on public.software_submissions (icon_path);
create index if not exists software_submissions_download_path_idx
    on public.software_submissions (download_path);

alter table public.software_submissions enable row level security;

drop policy if exists "software submissions read" on public.software_submissions;
create policy "software submissions read"
    on public.software_submissions for select
    using (
        status = 'approved'
        or owner_id = auth.uid()
        or public.is_admin(auth.uid())
    );

drop policy if exists "software submissions insert own" on public.software_submissions;
create policy "software submissions insert own"
    on public.software_submissions for insert to authenticated
    with check (
        owner_id = auth.uid()
        and status = 'pending'
    );

drop policy if exists "software submissions admin update" on public.software_submissions;
create policy "software submissions admin update"
    on public.software_submissions for update to authenticated
    using (public.is_admin(auth.uid()))
    with check (public.is_admin(auth.uid()));

grant select on public.software_submissions to anon, authenticated;
grant insert, update on public.software_submissions to authenticated;

-- Private bucket: reviewers can sign pending files, the public can only sign
-- files that belong to an approved submission, and owners can sign their own
-- pending files. Uploads can be up to 500 MiB.
insert into storage.buckets (id, name, public, file_size_limit)
values ('software-submissions', 'software-submissions', false, 524288000)
on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit;

drop policy if exists "software submissions media read" on storage.objects;
create policy "software submissions media read"
    on storage.objects for select
    using (
        bucket_id = 'software-submissions'
        and (
            (storage.foldername(name))[1] = auth.uid()::text
            or public.is_admin(auth.uid())
            or exists (
                select 1
                  from public.software_submissions s
                 where s.status = 'approved'
                   and (s.icon_path = storage.objects.name or s.download_path = storage.objects.name)
            )
        )
    );

drop policy if exists "software submissions media insert own" on storage.objects;
create policy "software submissions media insert own"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'software-submissions'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "software submissions media update own" on storage.objects;
create policy "software submissions media update own"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'software-submissions'
        and (storage.foldername(name))[1] = auth.uid()::text
    )
    with check (
        bucket_id = 'software-submissions'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "software submissions media delete own" on storage.objects;
create policy "software submissions media delete own"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'software-submissions'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

-- Let the site owner review submissions. Admin rows are additive and safe to
-- re-run.  The Clover profile is the site's logged-in owner account.
insert into public.admins (user_id)
select id from public.profiles where lower(username) = 'clover'
on conflict (user_id) do nothing;

insert into public.admins (user_id)
select id from auth.users where lower(email) = 'iys-ian@outlook.com'
on conflict (user_id) do nothing;
