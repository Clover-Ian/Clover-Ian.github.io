-- One key = one IYS account, across EVERY product.
--
-- Run this whole file once in Supabase -> SQL Editor.
-- Before this fix, verify_key() checked ownership per (license_key, product),
-- so a recipient could activate the website and then another account could
-- claim the same IYSVIP key in IYS PDF (or any other app).
--
-- This migration:
--   1. Repairs existing split bindings: the earliest activation owns the key.
--   2. Makes verify_key() reject any account when another account already
--      owns the key, regardless of product.
--   3. Makes activate_site_license() also respect app activations by another
--      account, so the website cannot be claimed after an app activation.
--      New website keys are queued behind the account's existing keys by
--      setting starts_at/expires_at (as the website's queue expects).
--
-- IMPORTANT: re-run this whole file if you applied the first version. That
-- first version replaced activate_site_license with an old copy that did not
-- write starts_at, so two newly activated website keys both became active.

-- 1) Repair historical split bindings. The first account that activated the
-- key owns it; later activations by other accounts are removed.
do $$
declare
    n int := 0;
begin
    with ranked as (
        select license_key, user_id,
               row_number() over (
                   partition by license_key
                   order by activated_at asc, user_id asc
               ) as rn
          from public.license_activations
    ),
    canonical as (
        select license_key, user_id from ranked where rn = 1
    )
    delete from public.license_activations a
    using canonical c
    where a.license_key = c.license_key
      and a.user_id <> c.user_id;
    get diagnostics n = row_count;
    raise notice 'removed % conflicting license_activations rows', n;

    with ranked as (
        select license_key, user_id,
               row_number() over (
                   partition by license_key
                   order by activated_at asc, user_id asc
               ) as rn
          from public.license_activations
    ),
    canonical as (
        select license_key, user_id from ranked where rn = 1
    )
    delete from public.site_license_activations s
    using canonical c
    where s.license_key = c.license_key
      and s.user_id <> c.user_id;

    with ranked as (
        select license_key, user_id,
               row_number() over (
                   partition by license_key
                   order by activated_at asc, user_id asc
               ) as rn
          from public.license_activations
    ),
    canonical as (
        select license_key, user_id from ranked where rn = 1
    )
    delete from public.user_site_license u
    using canonical c
    where upper(u.license_key) = c.license_key
      and u.user_id <> c.user_id;
end $$;

-- 2) Verify app activation (used by IYS PDF and the other IYS apps).
create or replace function public.verify_key(p_candidate text, p_app text default 'archiver')
returns table (
    status       text,
    days         int,
    activated_at timestamptz,
    expires_at   timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_me      uuid := auth.uid();
    v_key     text := upper(regexp_replace(p_candidate, '\s', '', 'g'));
    v_days    int;
    v_revoked boolean;
    v_found   boolean := false;
    v_started timestamptz;
    v_ends    timestamptz;
begin
    if v_me is null then
        return query select 'sign_in_required'::text, 0, null::timestamptz, null::timestamptz;
        return;
    end if;

    select k.days, k.revoked, true
      into v_days, v_revoked, v_found
      from public.issued_keys k
     where k.license_key = v_key;

    if not coalesce(v_found, false) then
        return query select 'unknown'::text, 0, null::timestamptz, null::timestamptz;
        return;
    end if;

    if v_revoked then
        return query select 'revoked'::text, v_days, null::timestamptz, null::timestamptz;
        return;
    end if;

    if not exists (
        select 1 from public.issued_keys k
         where k.license_key = v_key
           and (p_app = any(k.products) or 'iys-all' = any(k.products))
    ) then
        return query select 'wrong_app'::text, v_days, null::timestamptz, null::timestamptz;
        return;
    end if;

    -- Serialize first-activation for this key so two products cannot be
    -- claimed concurrently by different accounts.
    perform pg_advisory_xact_lock(hashtext(v_key)::bigint);

    -- One key belongs to one account across every product. If any other
    -- account owns an activation (website or any app), this key is taken.
    if exists (
        select 1 from public.license_activations a
         where a.license_key = v_key and a.user_id <> v_me
    ) or exists (
        select 1 from public.site_license_activations s
         where s.license_key = v_key and s.user_id <> v_me
    ) or exists (
        select 1 from public.user_site_license u
         where upper(u.license_key) = v_key and u.user_id <> v_me
    ) then
        return query select 'taken'::text, v_days, null::timestamptz, null::timestamptz;
        return;
    end if;

    -- The owner may activate another product of the same key. The expiry
    -- for this product starts from this product's own activation row, as before.
    insert into public.license_activations (license_key, user_id, product)
    values (v_key, v_me, p_app)
    on conflict (license_key, product) do nothing;

    select a.activated_at
      into v_started
      from public.license_activations a
     where a.license_key = v_key and a.product = p_app
     limit 1;

    if v_started is null then
        return query select 'taken'::text, v_days, null::timestamptz, null::timestamptz;
        return;
    end if;

    if v_days = 0 then
        v_ends := null;
    else
        v_ends := v_started + make_interval(days => v_days);
    end if;

    if v_ends is not null and v_ends < now() then
        return query select 'expired'::text, v_days, v_started, v_ends;
        return;
    end if;

    return query select 'ok'::text, v_days, v_started, v_ends;
end;
$$;

grant execute on function public.verify_key(text, text) to authenticated;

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

-- After running, this must return zero rows:
--   select license_key, count(distinct user_id)
--     from public.license_activations
--    group by license_key
--   having count(distinct user_id) > 1;
