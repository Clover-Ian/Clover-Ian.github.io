-- 用户移除自己的会员 key：用 security definer 函数，绕过 RLS 的策略差异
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
    if auth.uid() is null then
        return false;
    end if;
    if canonical = '' then
        return false;
    end if;

    delete from public.site_license_activations
     where upper(license_key) = canonical
       and user_id = auth.uid();
    get diagnostics did = row_count;

    delete from public.user_site_license
     where upper(license_key) = canonical
       and user_id = auth.uid();

    return did > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;

-- 删除后重排剩余 key
create or replace function public.resync_site_queue()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    r      record;
    cursor timestamptz := now();
    span   interval;
begin
    if auth.uid() is null then
        return;
    end if;

    for r in
        select * from public.site_license_activations
         where user_id = auth.uid()
         order by coalesce(starts_at, activated_at), activated_at
    loop
        if r.starts_at is null or r.starts_at <= now() then
            cursor := greatest(cursor, coalesce(r.expires_at, cursor));
            continue;
        end if;

        span := case when r.expires_at is null then null else r.expires_at - r.starts_at end;

        update public.site_license_activations
           set starts_at  = cursor,
               expires_at = case when span is null then null else cursor + span end
         where license_key = r.license_key;

        cursor := case when span is null then cursor else cursor + span end;
    end loop;
end;
$$;

grant execute on function public.resync_site_queue() to authenticated;
