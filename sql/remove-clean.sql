-- Remove：把这条 key 的所有痕迹从"生效/激活"表里清掉，不留在 IYS Pro 列表里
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

    delete from public.site_license_activations
     where upper(license_key) = canonical and user_id = auth.uid();
    get diagnostics did = row_count;

    delete from public.user_site_license
     where upper(license_key) = canonical and user_id = auth.uid();

    delete from public.license_activations
     where upper(license_key) = canonical and user_id = auth.uid();

    return did > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;
