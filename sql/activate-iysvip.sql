-- IYSVIP（iys-all）也能激活网站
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

    -- 必须是为网站发的 key
    if not ('clover-ian.github.io' = any(k.products) or 'iys-all' = any(k.products)) then
        return jsonb_build_object(
            'status', 'wrong-product',
            'products', to_jsonb(k.products)
        );
    end if;

    select * into a from public.site_license_activations s
     where s.license_key = canonical limit 1;

    if a.user_id is not null then
        if a.user_id <> auth.uid() then
            return jsonb_build_object('status', 'taken');
        end if;

        if a.expires_at is not null and a.expires_at < now() then
            return jsonb_build_object('status', 'expired', 'expires_at', a.expires_at);
        end if;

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

    -- 同一把 key 可能同时在 App 里激活过，冲突就跳过（不指定列，避免主键不匹配）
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
