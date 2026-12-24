-- HOTFIX after the 2026-12-24 one-key-one-account.sql run.
-- The first version replaced activate_site_license without setting starts_at,
-- so new website keys were both shown Active instead of Queued.
-- Run this file once in Supabase -> SQL Editor (or re-run the whole updated
-- one-key-one-account.sql). It only redefines activate_site_license.

-- 3) Website activation: also respect an app activation by another account.
--    New website keys queue behind the account's existing website keys.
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
    begin_at   timestamptz;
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

    perform pg_advisory_xact_lock(hashtext(canonical)::bigint);

    -- Already bound to another account through the website or ANY app.
    select usl.user_id into owner
      from public.user_site_license usl
     where upper(usl.license_key) = canonical
     limit 1;

    if owner is not null and owner <> auth.uid() then
        return jsonb_build_object('status', 'taken');
    end if;

    if exists (
        select 1 from public.license_activations l
         where l.license_key = canonical and l.user_id <> auth.uid()
    ) then
        return jsonb_build_object('status', 'taken');
    end if;

    select * into a from public.site_license_activations s
     where s.license_key = canonical limit 1;

    if a.user_id is not null and a.user_id <> auth.uid() then
        return jsonb_build_object('status', 'taken');
    end if;

    -- Existing activation for this account: report its real queue state.
    if a.user_id = auth.uid() then
        if a.expires_at is not null and a.expires_at < now() then
            return jsonb_build_object('status', 'expired', 'expires_at', a.expires_at);
        end if;
        if coalesce(a.starts_at, a.activated_at) > now() then
            return jsonb_build_object(
                'status', 'queued',
                'starts_at', coalesce(a.starts_at, a.activated_at),
                'expires_at', a.expires_at,
                'activated_at', a.activated_at,
                'days', k.days);
        end if;
        return jsonb_build_object(
            'status', 'active',
            'starts_at', coalesce(a.starts_at, a.activated_at),
            'expires_at', a.expires_at,
            'activated_at', a.activated_at,
            'days', k.days);
    end if;

    -- Put a new website key after this account's last website key.
    -- Include queued keys as well as the currently active one, so adding a
    -- key never overlaps the remaining time of an earlier key.
    select greatest(
               now(),
               coalesce(max(coalesce(s.expires_at, s.starts_at, s.activated_at)), now())
           )
      into begin_at
      from public.site_license_activations s
      left join public.issued_keys ik on ik.license_key = s.license_key
     where s.user_id = auth.uid()
       and upper(s.license_key) <> canonical
       and s.removed_at is null
       and not coalesce(ik.revoked, false)
       and (s.expires_at is null or s.expires_at > now());

    exp := case when k.days = 0 then null
                else begin_at + make_interval(days => k.days) end;

    insert into public.site_license_activations (license_key, user_id, starts_at, expires_at)
    values (canonical, auth.uid(), begin_at, exp);

    insert into public.license_activations (license_key, user_id, product)
    values (canonical, auth.uid(), 'clover-ian.github.io')
    on conflict do nothing;

    insert into public.user_site_license (user_id, license_key, updated_at)
    values (auth.uid(), canonical, now())
    on conflict (user_id) do update
        set license_key = excluded.license_key,
            updated_at  = excluded.updated_at;

    return jsonb_build_object(
        'status', case when begin_at > now() then 'queued' else 'active' end,
        'starts_at', begin_at,
        'expires_at', exp,
        'activated_at', now(),
        'days', k.days);
end;
$$;

grant execute on function public.activate_site_license(text) to authenticated;
