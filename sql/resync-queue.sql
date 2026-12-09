-- 删掉正在生效的 key 后，让后面排队的 key 自动往前顶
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
        select *
          from public.site_license_activations
         where user_id = auth.uid()
         order by coalesce(starts_at, activated_at), activated_at
    loop
        -- 已经在跑的：把游标推到它的到期时间
        if r.starts_at is null or r.starts_at <= now() then
            cursor := greatest(cursor, coalesce(r.expires_at, cursor));
            continue;
        end if;

        -- 排队中的：改成从游标开始，时长保持不变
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
