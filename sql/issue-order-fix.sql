-- 一键发号：按订单里的 plan 生成正确的档位/时长/key
-- 字符集避开容易混淆的 I/O/0/1
create or replace function public.iys_random_key()
returns text
language plpgsql
volatile
as $$
declare
    alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    out_key  text := 'IYS';
    i        int;
    j        int;
begin
    for i in 1..8 loop
        out_key := out_key || '-';
        for j in 1..5 loop
            out_key := out_key || substr(alphabet, floor(random() * length(alphabet))::int + 1, 1);
        end loop;
    end loop;
    return out_key;
end;
$$;

drop function if exists public.admin_issue_order(text, uuid);

create or replace function public.admin_issue_order(p_passcode text, p_order uuid, p_reissue boolean default false)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    o        record;
    plan_id  text;
    tier_id  text := 'vip';
    days_n   int  := 30;
    apps     text[] := ARRAY['clover-ian.github.io'];
    new_key  text;
    begin_at timestamptz;
    exp      timestamptz;
begin
    if p_passcode <> 'iys-pro-00a3ae0d26e8959c0f5759b05a2d71ca' then
        return null;
    end if;

    select * into o from public.site_orders where id = p_order;
    if o.id is null then
        return null;
    end if;

    if coalesce(o.issued_key, '') <> '' and not p_reissue then
        return o.issued_key;
    end if;

    if coalesce(o.issued_key, '') <> '' and p_reissue then
        update public.issued_keys set revoked = true
         where upper(license_key) = upper(o.issued_key);
    end if;

    plan_id := lower(coalesce(o.plan, ''));

    if plan_id like 'iysvip%' then
        tier_id := 'iysvip';
        apps := ARRAY['iys-all'];
        days_n := case
            when plan_id like '%5y%' then 1825
            when plan_id like '%2y%' then 730
            when plan_id like '%3y%' then 1095
            when plan_id like '%5m%' then 150
            else 365 end;
    elsif plan_id like 'svip%' then
        tier_id := 'svip';
        days_n := 365;
    else
        tier_id := 'vip';
        days_n := coalesce(nullif(regexp_replace(plan_id, '\D', '', 'g'), '')::int, 30);
    end if;

    -- 排在该账号现有有效 key 之后
    select greatest(now(), coalesce(max(coalesce(s.expires_at, s.starts_at, s.activated_at)), now()))
      into begin_at
      from public.site_license_activations s
     where s.user_id = o.user_id
       and s.removed_at is null
       and coalesce(s.expires_at, 'infinity'::timestamptz) > now();

    exp := case when days_n = 0 then null else begin_at + make_interval(days => days_n) end;
    new_key := public.iys_random_key();

    insert into public.issued_keys (license_key, products, days, note, tier)
    values (new_key, apps, days_n, 'order ' || coalesce(o.ref, ''), tier_id);

    insert into public.license_activations (license_key, user_id, product)
    values (new_key, o.user_id, 'clover-ian.github.io')
    on conflict do nothing;

    insert into public.site_license_activations (license_key, user_id, starts_at, expires_at)
    values (new_key, o.user_id, begin_at, exp);

    insert into public.user_site_license (user_id, license_key, updated_at)
    values (o.user_id, new_key, now())
    on conflict (user_id) do update
        set license_key = excluded.license_key,
            updated_at  = excluded.updated_at;

    update public.site_orders
       set status = 'issued',
           issued_key = new_key
     where id = p_order;

    return new_key;
end;
$$;

grant execute on function public.admin_issue_order(text, uuid, boolean) to anon, authenticated;
