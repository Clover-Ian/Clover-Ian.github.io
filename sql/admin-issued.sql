-- 1) 列出所有已发但未激活的 key
create or replace function public.admin_issued_keys(p_passcode text)
returns table (
    license_key text,
    products    text[],
    days        int,
    note        text,
    revoked     boolean,
    created_at  timestamptz,
    activated   boolean
)
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return;
    end if;

    return query
    select k.license_key,
           k.products,
           k.days,
           coalesce(nullif(n.note, ''), k.note, ''),
           k.revoked,
           k.created_at,
           exists (
               select 1 from public.license_activations a
                where upper(a.license_key) = upper(k.license_key)
           ) as activated
      from public.issued_keys k
      left join public.key_notes n on upper(n.license_key) = upper(k.license_key)
     order by k.created_at desc
     limit 500;
end;
$$;

grant execute on function public.admin_issued_keys(text) to anon, authenticated;

-- 2) 直接把一把 key 给某个用户（按邮箱或用户名）
create or replace function public.admin_assign_key(
    p_passcode text,
    p_key text,
    p_who text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    canonical text := upper(trim(coalesce(p_key, '')));
    needle    text := lower(trim(coalesce(p_who, '')));
    target    uuid;
    k         record;
    exp       timestamptz;
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return jsonb_build_object('ok', false, 'reason', 'passcode');
    end if;

    select * into k from public.issued_keys where upper(license_key) = canonical;
    if k.license_key is null then
        return jsonb_build_object('ok', false, 'reason', 'not-found');
    end if;
    if k.revoked then
        return jsonb_build_object('ok', false, 'reason', 'revoked');
    end if;

    select u.id into target
      from auth.users u
      left join public.profiles p on p.id = u.id
     where lower(u.email::text) = needle
        or lower(coalesce(p.username, '')) = needle
        or lower(coalesce(u.raw_user_meta_data->>'display_name', '')) = needle
     limit 1;

    if target is null then
        return jsonb_build_object('ok', false, 'reason', 'user-not-found');
    end if;

    exp := case when k.days = 0 then null
                else now() + make_interval(days => k.days) end;

    insert into public.site_license_activations (license_key, user_id, expires_at)
    values (canonical, target, exp)
    on conflict (license_key) do update
        set user_id = excluded.user_id,
            expires_at = excluded.expires_at;

    insert into public.license_activations (license_key, user_id, product)
    values (canonical, target, 'clover-ian.github.io')
    on conflict do nothing;

    insert into public.user_site_license (user_id, license_key, updated_at)
    values (target, canonical, now())
    on conflict (user_id) do update
        set license_key = excluded.license_key,
            updated_at  = excluded.updated_at;

    return jsonb_build_object('ok', true, 'user_id', target, 'days', k.days);
end;
$$;

grant execute on function public.admin_assign_key(text, text, text) to anon, authenticated;

-- 3) 删除未激活的 key
create or replace function public.admin_delete_issued(p_passcode text, p_key text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return false;
    end if;

    delete from public.issued_keys where upper(license_key) = upper(trim(p_key));
    return true;
end;
$$;

grant execute on function public.admin_delete_issued(text, text) to anon, authenticated;

-- 4) 清空所有未激活的 key
create or replace function public.admin_delete_unused(p_passcode text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
    removed int;
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return -1;
    end if;

    with gone as (
        delete from public.issued_keys k
         where not exists (
             select 1 from public.license_activations a
              where upper(a.license_key) = upper(k.license_key)
         )
        returning 1
    )
    select count(*) into removed from gone;

    return coalesce(removed, 0);
end;
$$;

grant execute on function public.admin_delete_unused(text) to anon, authenticated;
