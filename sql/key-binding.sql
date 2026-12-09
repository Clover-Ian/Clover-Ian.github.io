-- C 方案：Remove 只解除激活，key 仍绑定原账号，别人无法拿走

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
     where upper(license_key) = canonical
       and user_id = auth.uid();
    get diagnostics did = row_count;

    -- user_site_license 保留：这把 key 仍然属于这个账号
    return did > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;

-- 激活时检查绑定：key 已被别的账号占用就拒绝
create or replace function public.activate_site_license(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    canonical text := upper(trim(coalesce(p_key, '')));
    k         record;
    a         record;
    owner     uuid;
    exp       timestamptz;
begin
    if auth.uid() is null then
        return jsonb_build_object('status', 'signin');
    end if;

    select * into k from public.issued_keys i
     where upper(i.license_key) = canonical limit 1;

    if k.license_key is null then
        return jsonb_build_object('status', 'not-found');
    end if;

    if k.revoked then
        return jsonb_build_object('status', 'revoked');
    end if;

    if not ('clover-ian.github.io' = any(k.products) or 'iys-all' = any(k.products)) then
        return jsonb_build_object(
            'status', 'wrong-product',
            'products', to_jsonb(k.products)
        );
    end if;

    -- 已经绑定给别的账号 → 拒绝
    select usl.user_id into owner
      from public.user_site_license usl
     where upper(usl.license_key) = canonical
     limit 1;

    if owner is not null and owner <> auth.uid() then
        return jsonb_build_object('status', 'taken');
    end if;

    select * into a from public.site_license_activations s
     where s.license_key = canonical limit 1;

    if a.user_id is not null and a.user_id <> auth.uid() then
        return jsonb_build_object('status', 'taken');
    end if;

    -- 重新激活：沿用之前算好的排队时间
    if a.user_id = auth.uid() and a.expires_at is not null and a.expires_at < now() then
        return jsonb_build_object('status', 'expired', 'expires_at', a.expires_at);
    end if;

    if a.user_id = auth.uid() then
        return jsonb_build_object(
            'status', 'active',
            'expires_at', a.expires_at,
            'activated_at', a.activated_at,
            'days', k.days);
    end if;

    exp := case when k.days = 0 then null
                else now() + make_interval(days => k.days) end;

    insert into public.site_license_activations (license_key, user_id, expires_at)
    values (canonical, auth.uid(), exp);

    insert into public.license_activations (license_key, user_id, product)
    values (canonical, auth.uid(), 'clover-ian.github.io')
    on conflict do nothing;

    insert into public.user_site_license (user_id, license_key, updated_at)
    values (auth.uid(), canonical, now())
    on conflict (user_id) do update
        set license_key = excluded.license_key,
            updated_at  = excluded.updated_at;

    return jsonb_build_object(
        'status', 'active',
        'expires_at', exp,
        'activated_at', now(),
        'days', k.days);
end;
$$;

grant execute on function public.activate_site_license(text) to authenticated;
