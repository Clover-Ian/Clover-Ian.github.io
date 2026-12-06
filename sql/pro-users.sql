-- 公开查询：这些用户里谁是 Site Pro（用于排行榜角标）
create or replace function public.pro_users(p_ids uuid[])
returns table (user_id uuid)
language sql
security definer
set search_path = public
as $$
    select distinct l.user_id
      from public.site_license_activations l
     where l.user_id = any (p_ids)
       and (l.starts_at is null or l.starts_at <= now())
       and (l.expires_at is null or l.expires_at > now());
$$;

grant execute on function public.pro_users(uuid[]) to anon, authenticated;
