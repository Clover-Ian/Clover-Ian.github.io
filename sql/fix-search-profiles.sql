-- 1) profiles 的写权限（缺失会导致 Settings 保存用户名 403）
alter table public.profiles enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select using (true);

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles
    for insert to authenticated with check (auth.uid() = id);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
    for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;

-- 2) search_users：ORDER BY username 与 OUT 参数同名，改成按列序号排序
create or replace function public.search_users(p_query text)
returns table (
    user_id      uuid,
    username     text,
    avatar_url   text,
    is_pro       boolean,
    allow_follow boolean
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    needle text := lower(trim(coalesce(p_query, '')));
begin
    if auth.uid() is null or length(needle) < 1 then
        return;
    end if;

    return query
    select p.id,
           coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'display_name', ''), 'unnamed')::text,
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
           exists (
               select 1 from public.site_license_activations s
                where s.user_id = p.id
                  and (s.starts_at is null or s.starts_at <= now())
                  and (s.expires_at is null or s.expires_at > now())
           ),
           p.allow_follow
      from public.profiles p
      join auth.users u on u.id = p.id
     where lower(coalesce(nullif(p.username, ''), u.raw_user_meta_data->>'display_name', '')) like needle || '%'
       and p.id <> auth.uid()
     order by 2
     limit 12;
end;
$$;

grant execute on function public.search_users(text) to authenticated;
