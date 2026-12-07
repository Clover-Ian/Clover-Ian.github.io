-- IYS User 用：哪些用户当前是网站 Pro（只看网站，不看 App）
create or replace function public.admin_pro_users(p_passcode text)
returns table (user_id uuid)
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return;
    end if;

    return query
    select distinct s.user_id
      from public.site_license_activations s
     where (s.starts_at is null or s.starts_at <= now())
       and (s.expires_at is null or s.expires_at > now())
       and not exists (
           select 1 from public.issued_keys k
            where upper(k.license_key) = upper(s.license_key) and k.revoked
       );
end;
$$;

grant execute on function public.admin_pro_users(text) to anon, authenticated;
