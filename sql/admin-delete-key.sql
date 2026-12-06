-- 永久删除一把 key 的激活记录（不可恢复，和 Disable/Hidden 不同）
create or replace function public.admin_delete_key(p_passcode text, p_key text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    canonical text := upper(trim(coalesce(p_key, '')));
begin
    if p_passcode <> 'iys-pro-8074ed5a77cfe853' then
        return false;
    end if;
    if canonical = '' then
        return false;
    end if;

    delete from public.site_license_activations where upper(license_key) = canonical;
    delete from public.license_activations      where upper(license_key) = canonical;
    delete from public.user_site_license        where upper(license_key) = canonical;

    -- 同时在 issued_keys 里撤销，防止这把 key 再被激活
    update public.issued_keys
       set revoked = true
     where upper(license_key) = canonical;

    return true;
end;
$$;

grant execute on function public.admin_delete_key(text, text) to anon, authenticated;
