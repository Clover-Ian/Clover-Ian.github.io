-- 恢复 admin_activations：带 revoked / removed_at，口令为当前值
alter table public.site_license_activations add column if not exists removed_at timestamptz;
alter table public.license_activations add column if not exists removed_at timestamptz;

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
    starts_at    timestamptz,
    revoked      boolean,
    removed_at   timestamptz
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
           coalesce(nullif(pr.username, ''), nullif(u.raw_user_meta_data->>'display_name', ''), u.email::text, '—')::text,
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
           coalesce(nullif(n.note, ''), k.note, '')::text,
           coalesce(k.days, 0),
           coalesce(s.expires_at,
                    case when k.days is null or k.days = 0 then null
                         else a.activated_at + make_interval(days => k.days) end),
           coalesce(s.starts_at, a.activated_at),
           coalesce(k.revoked, false),
           coalesce(a.removed_at, s.removed_at)
      from public.license_activations a
      left join public.site_license_activations s
             on s.license_key = a.license_key
            and a.product = 'clover-ian.github.io'
      left join public.issued_keys k on upper(k.license_key) = upper(a.license_key)
      left join public.key_notes n on upper(n.license_key) = upper(a.license_key)
      left join public.profiles pr on pr.id = a.user_id
      join auth.users u on u.id = a.user_id
     order by a.activated_at desc
     limit 500;
end;
$$;

grant execute on function public.admin_activations(text) to anon, authenticated;
