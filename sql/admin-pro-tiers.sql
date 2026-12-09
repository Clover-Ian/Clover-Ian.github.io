-- IYS User：把 Pro 列升级成会员档位
drop function if exists public.admin_pro_users(text);

create or replace function public.admin_pro_users(p_passcode text)
returns table (user_id uuid, tier text)
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return;
    end if;

    return query
    select s.user_id,
           case
               when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
               when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
               else 'vip'
           end
      from public.site_license_activations s
      left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
     where (s.starts_at is null or s.starts_at <= now())
       and (s.expires_at is null or s.expires_at > now())
       and not exists (
           select 1 from public.issued_keys x
            where upper(x.license_key) = upper(s.license_key) and x.revoked
       )
     group by s.user_id;
end;
$$;

grant execute on function public.admin_pro_users(text) to anon, authenticated;

-- 把某把 key 的档位改正（示例）
-- update public.issued_keys set tier = 'iysvip' where upper(license_key) = 'IYS-...';
