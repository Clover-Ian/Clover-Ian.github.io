-- IYSVIP 的 key（products = iys-all）也能解锁单个 App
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
    v_owner   uuid;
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

    select a.user_id, a.activated_at
      into v_owner, v_started
      from public.license_activations a
     where a.license_key = v_key and a.product = p_app
     limit 1;

    if v_owner is null then
        insert into public.license_activations (license_key, user_id, product)
        values (v_key, v_me, p_app);

        select a.user_id, a.activated_at
          into v_owner, v_started
          from public.license_activations a
         where a.license_key = v_key and a.product = p_app
         limit 1;
    end if;

    if v_owner <> v_me then
        return query select 'taken'::text, v_days, v_started, null::timestamptz;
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
