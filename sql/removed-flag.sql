-- 归档方式：不删行，打上 removed_at；所有"生效中"的判断都排除它
alter table public.site_license_activations
    add column if not exists removed_at timestamptz;

alter table public.license_activations
    add column if not exists removed_at timestamptz;

create or replace function public.remove_my_site_key(p_key text)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    canonical text := upper(trim(coalesce(p_key, '')));
    hit       int := 0;
begin
    if auth.uid() is null or canonical = '' then
        return false;
    end if;

    update public.site_license_activations
       set removed_at = now()
     where upper(license_key) = canonical
       and user_id = auth.uid()
       and removed_at is null;
    get diagnostics hit = row_count;

    update public.license_activations
       set removed_at = now()
     where upper(license_key) = canonical
       and user_id = auth.uid()
       and removed_at is null;

    delete from public.user_site_license
     where upper(license_key) = canonical and user_id = auth.uid();

    update public.issued_keys
       set revoked = true
     where upper(license_key) = canonical;

    return hit > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;

-- 所有"算不算生效"的地方都排除已移除
create or replace function public.my_tier()
returns text
language sql
security definer
set search_path = public, auth
as $$
    select coalesce(
        (select case
                    when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
                    when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
                    else 'vip'
                end
           from public.site_license_activations s
           left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
          where s.user_id = auth.uid()
            and s.removed_at is null
            and (s.starts_at is null or s.starts_at <= now())
            and (s.expires_at is null or s.expires_at > now())
            and not exists (
                select 1 from public.issued_keys x
                 where upper(x.license_key) = upper(s.license_key) and x.revoked
            )),
        null::text
    );
$$;

grant execute on function public.my_tier() to authenticated;

create or replace function public.pro_users(p_ids uuid[])
returns table (user_id uuid)
language sql
security definer
set search_path = public
as $$
    select distinct l.user_id
      from public.site_license_activations l
     where l.user_id = any (p_ids)
       and l.removed_at is null
       and (l.starts_at is null or l.starts_at <= now())
       and (l.expires_at is null or l.expires_at > now())
       and not exists (
           select 1 from public.issued_keys k
            where upper(k.license_key) = upper(l.license_key) and k.revoked
       );
$$;

grant execute on function public.pro_users(uuid[]) to anon, authenticated;

create or replace function public.admin_pro_users(p_passcode text)
returns table (user_id uuid, tier text)
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return;
    end if;

    return query
    select s.user_id,
           case
               when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
               when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
               else 'vip'
           end
      from public.site_license_activations s
      left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
     where s.removed_at is null
       and (s.starts_at is null or s.starts_at <= now())
       and (s.expires_at is null or s.expires_at > now())
       and not exists (
           select 1 from public.issued_keys x
            where upper(x.license_key) = upper(s.license_key) and x.revoked
       )
     group by s.user_id;
end;
$$;

grant execute on function public.admin_pro_users(text) to anon, authenticated;

-- 后台激活列表带上 removed_at（返回列变了，必须先删）
drop function if exists public.admin_activations(text);

create or replace function public.admin_activations(p_passcode text)
returns table (
    license_key  text,
    product      text,
    activated_at timestamptz,
    user_id      uuid,
    email        text,
    name         text,
    avatar_url   text,
    note         text,
    days         int,
    expires_at   timestamptz,
    starts_at    timestamptz,
    removed_at   timestamptz,
    revoked      boolean
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return;
    end if;

    return query
    select a.license_key, a.product, a.activated_at, a.user_id,
           u.email::text,
           coalesce(nullif(pr.username, u.email::text),
                    nullif(u.raw_user_meta_data->>'display_name', u.email::text),
                    u.raw_user_meta_data->>'username', '—'),
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
           coalesce(nullif(n.note, ''), k.note, ''),
           k.days,
           coalesce(sl.expires_at,
                    case when k.days is null then null
                         when k.days = 0 then null
                         else a.activated_at + make_interval(days => k.days) end),
           coalesce(sl.starts_at, a.activated_at),
           coalesce(a.removed_at, sl.removed_at),
           coalesce(k.revoked, false)
      from public.license_activations a
      left join public.site_license_activations sl
             on sl.license_key = a.license_key
            and a.product = 'clover-ian.github.io'
      join auth.users u on u.id = a.user_id
      left join public.profiles pr on pr.id = a.user_id
      left join public.key_notes n on n.license_key = a.license_key
      left join public.issued_keys k on k.license_key = a.license_key
     order by a.activated_at desc
     limit 500;
end;
$$;

grant execute on function public.admin_activations(text) to anon, authenticated;
