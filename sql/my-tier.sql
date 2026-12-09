-- 一次调用拿到当前账号的会员档位（服务端判定，不依赖任何本地缓存）
create or replace function public.my_tier()
returns text
language sql
security definer
set search_path = public, auth
as $$
    select coalesce(
        (select case
                    when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
                    when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
                    else 'vip'
                end
           from public.site_license_activations s
           left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
          where s.user_id = auth.uid()
            and (s.starts_at is null or s.starts_at <= now())
            and (s.expires_at is null or s.expires_at > now())
            and not exists (
                select 1 from public.issued_keys x
                 where upper(x.license_key) = upper(s.license_key) and x.revoked
            )),
        null::text
    );
$$;

grant execute on function public.my_tier() to authenticated;
