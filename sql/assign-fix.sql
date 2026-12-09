-- 直接从 IYS Pro 发给用户的 key 也要排队，而不是立刻开始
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
    begin_at  timestamptz;
    exp       timestamptz;
begin
    if p_passcode <> 'iys-pro-00a3ae0d26e8959c0f5759b05a2d71ca' then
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

    -- 只排在"真正生效/还在排队"的 key 后面；
    -- 过期、已移除、已作废的都不算
    select greatest(
               now(),
               coalesce(max(coalesce(s.expires_at, s.starts_at, s.activated_at)), now())
           )
      into begin_at
      from public.site_license_activations s
     where s.user_id = target
       and upper(s.license_key) <> canonical
       and s.removed_at is null
       and coalesce(s.expires_at, 'infinity'::timestamptz) > now()
       and not exists (
           select 1 from public.issued_keys x
            where upper(x.license_key) = upper(s.license_key) and x.revoked
       );

    exp := case when k.days = 0 then null
                else begin_at + make_interval(days => k.days) end;

    insert into public.site_license_activations (license_key, user_id, starts_at, expires_at)
    values (canonical, target, begin_at, exp)
    on conflict (license_key) do update
        set user_id   = excluded.user_id,
            starts_at = excluded.starts_at,
            expires_at = excluded.expires_at;

    insert into public.license_activations (license_key, user_id, product)
    values (canonical, target, 'clover-ian.github.io')
    on conflict do nothing;

    insert into public.user_site_license (user_id, license_key, updated_at)
    values (target, canonical, now())
    on conflict (user_id) do update
        set license_key = excluded.license_key,
            updated_at  = excluded.updated_at;

    return jsonb_build_object('ok', true, 'user_id', target, 'days', k.days, 'starts_at', begin_at);
end;
$$;

grant execute on function public.admin_assign_key(text, text, text) to anon, authenticated;
