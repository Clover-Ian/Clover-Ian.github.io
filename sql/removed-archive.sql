-- 用户 Remove 后不留下空档：先归档到 removed_activations，再清理生效表
create table if not exists public.removed_activations (
    id           bigserial primary key,
    license_key  text not null,
    user_id      uuid,
    product      text,
    activated_at timestamptz,
    starts_at    timestamptz,
    expires_at   timestamptz,
    removed_at   timestamptz not null default now()
);

alter table public.removed_activations enable row level security;
revoke all on public.removed_activations from anon, authenticated;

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

    if not exists (
        select 1 from public.site_license_activations s
         where upper(s.license_key) = canonical and s.user_id = auth.uid()
    ) then
        return false;
    end if;

    -- 归档：保留谁用过、什么时候开始/到期
    insert into public.removed_activations
        (license_key, user_id, product, activated_at, starts_at, expires_at)
    select s.license_key, s.user_id, 'clover-ian.github.io',
           s.activated_at, s.starts_at, s.expires_at
      from public.site_license_activations s
     where upper(s.license_key) = canonical and s.user_id = auth.uid();

    delete from public.site_license_activations
     where upper(license_key) = canonical and user_id = auth.uid();
    get diagnostics did = row_count;

    delete from public.user_site_license
     where upper(license_key) = canonical and user_id = auth.uid();

    delete from public.license_activations
     where upper(license_key) = canonical and user_id = auth.uid();

    update public.issued_keys
       set revoked = true
     where upper(license_key) = canonical;

    return did > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;

-- IYS Pro：Removed 标签页
create or replace function public.admin_removed_activations(p_passcode text)
returns table (
    license_key text,
    email       text,
    name        text,
    product     text,
    activated_at timestamptz,
    expires_at  timestamptz,
    removed_at  timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return;
    end if;

    return query
    select r.license_key,
           u.email::text,
           coalesce(nullif(pr.username, ''), u.raw_user_meta_data->>'display_name', '—')::text,
           coalesce(r.product, 'clover-ian.github.io'),
           r.activated_at,
           r.expires_at,
           r.removed_at
      from public.removed_activations r
      left join auth.users u on u.id = r.user_id
      left join public.profiles pr on pr.id = r.user_id
     order by r.removed_at desc
     limit 500;
end;
$$;

grant execute on function public.admin_removed_activations(text) to anon, authenticated;
