-- 恢复成之前能用的 admin_activations（含 revoked），只把口令换成当前值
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
    starts_at    timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
    if p_passcode <> 'iys-pro-00a3ae0d26e8959c0f5759b05a2d71ca' then
        return;
    end if;

    return query
    select a.license_key,
           a.product,
           a.activated_at,
           a.user_id,
           u.email::text,
           coalesce(nullif(pr.username, u.email::text),
                    nullif(u.raw_user_meta_data->>'display_name', u.email::text),
                    u.raw_user_meta_data->>'username',
                    '—'),
           coalesce(u.raw_user_meta_data->>'avatar_url',
                    u.raw_user_meta_data->>'picture'),
           coalesce(nullif(n.note, ''), k.note, ''),
           k.days,
           coalesce(sl.expires_at,
                    case when k.days is null then null
                         when k.days = 0 then null
                         else a.activated_at + make_interval(days => k.days) end),
           coalesce(sl.starts_at, a.activated_at)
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

-- Remove 恢复成"直接删掉这条激活"，不再作废整把 key
create or replace function public.remove_my_site_key(p_key text)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    canonical text := upper(trim(coalesce(p_key, '')));
    did       int := 0;
begin
    if auth.uid() is null or canonical = '' then
        return false;
    end if;

    delete from public.site_license_activations
     where upper(license_key) = canonical and user_id = auth.uid();
    get diagnostics did = row_count;

    delete from public.user_site_license
     where upper(license_key) = canonical and user_id = auth.uid();

    return did > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;
