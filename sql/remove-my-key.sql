-- 用户移除自己的 key：移除即作废，不能被任何人再次激活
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

    -- 必须是自己的 key 才允许作废
    if not exists (
        select 1 from public.site_license_activations s
         where upper(s.license_key) = canonical and s.user_id = auth.uid()
    ) then
        return false;
    end if;

    delete from public.site_license_activations
     where upper(license_key) = canonical and user_id = auth.uid();
    get diagnostics did = row_count;

    delete from public.user_site_license
     where upper(license_key) = canonical and user_id = auth.uid();

    delete from public.license_activations
     where upper(license_key) = canonical and user_id = auth.uid();

    -- 永久作废
    update public.issued_keys
       set revoked = true
     where upper(license_key) = canonical;

    return did > 0;
end;
$$;

grant execute on function public.remove_my_site_key(text) to authenticated;

-- 删除后把后面排队的 key 往前顶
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
