-- 以后台选择为准的会员等级：vip / svip / iysvip
alter table public.issued_keys
    add column if not exists tier text not null default 'vip';

alter table public.issued_keys
    drop constraint if exists issued_keys_tier_check;

alter table public.issued_keys
    add constraint issued_keys_tier_check
    check (tier in ('vip', 'svip', 'iysvip'));

-- 旧的五参数版本要先删，否则会变成两个重载
drop function if exists public.register_key(text, text, text[], integer, text);

create or replace function public.register_key(
    p_passcode text,
    p_key text,
    p_apps text[],
    p_days int,
    p_note text default '',
    p_tier text default 'vip'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return false;
    end if;

    insert into public.issued_keys (license_key, products, days, note, tier)
    values (upper(p_key), p_apps, p_days, coalesce(p_note, ''),
            case when lower(coalesce(p_tier, '')) in ('vip','svip','iysvip')
                 then lower(p_tier) else 'vip' end)
    on conflict (license_key) do update
        set products = excluded.products,
            days     = excluded.days,
            note     = case when excluded.note = ''
                            then public.issued_keys.note
                            else excluded.note end,
            tier     = excluded.tier;

    return true;
end;
$$;

grant execute on function public.register_key(text, text, text[], int, text, text) to anon, authenticated;

-- 给前端读的等级（返回列变了，必须先删）
drop function if exists public.my_key_meta();

create or replace function public.my_key_meta()
returns table (
    license_key text,
    days        int,
    note        text,
    tier        text
)
language sql
security definer
set search_path = public
as $$
    select k.license_key,
           k.days,
           coalesce(nullif(n.note, ''), k.note, '') as note,
           coalesce(k.tier, 'vip') as tier
      from public.site_license_activations s
      left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
      left join public.key_notes n on upper(n.license_key) = upper(s.license_key)
     where s.user_id = auth.uid();
$$;

grant execute on function public.my_key_meta() to authenticated;

-- 后台列表也带等级（返回列变了，必须先删）
drop function if exists public.admin_issued_keys(text);

create or replace function public.admin_issued_keys(p_passcode text)
returns table (
    license_key text,
    products    text[],
    days        int,
    note        text,
    revoked     boolean,
    created_at  timestamptz,
    activated   boolean,
    tier        text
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
    select k.license_key, k.products, k.days,
           coalesce(nullif(n.note, ''), k.note, ''),
           k.revoked, k.created_at,
           exists (select 1 from public.license_activations a
                    where upper(a.license_key) = upper(k.license_key)),
           coalesce(k.tier, 'vip')
      from public.issued_keys k
      left join public.key_notes n on upper(n.license_key) = upper(k.license_key)
     order by k.created_at desc
     limit 500;
end;
$$;

grant execute on function public.admin_issued_keys(text) to anon, authenticated;
