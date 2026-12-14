-- 删除 issued_keys 时，把对应的激活记录一并清掉，避免 IYS Pro 里还留着
create or replace function public.cleanup_key_activations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    delete from public.site_license_activations
     where upper(license_key) = upper(old.license_key);

    delete from public.license_activations
     where upper(license_key) = upper(old.license_key);

    delete from public.user_site_license
     where upper(license_key) = upper(old.license_key);

    return old;
end;
$$;

drop trigger if exists issued_keys_cleanup on public.issued_keys;
create trigger issued_keys_cleanup
after delete on public.issued_keys
for each row execute function public.cleanup_key_activations();

-- 一次性清理：已经删掉 issued_keys、但激活记录还残留的孤儿行
delete from public.license_activations a
 where not exists (
     select 1 from public.issued_keys k
      where upper(k.license_key) = upper(a.license_key)
 );

delete from public.site_license_activations s
 where not exists (
     select 1 from public.issued_keys k
      where upper(k.license_key) = upper(s.license_key)
 );

delete from public.user_site_license u
 where not exists (
     select 1 from public.issued_keys k
      where upper(k.license_key) = upper(u.license_key)
 );
