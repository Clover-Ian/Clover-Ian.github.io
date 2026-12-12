-- 搜索结果里带上会员档位
drop function if exists public.search_users(text);

create or replace function public.search_users(p_query text)
returns table (
    user_id      uuid,
    username     text,
    avatar_url   text,
    is_pro       boolean,
    allow_follow boolean,
    tier         text
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    needle text := lower(trim(coalesce(p_query, '')));
begin
    if auth.uid() is null or length(needle) < 1 then
        return;
    end if;

    return query
    select p.id,
           coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'display_name', ''), 'unnamed')::text,
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
           exists (
               select 1 from public.site_license_activations s
                where s.user_id = p.id
                  and s.removed_at is null
                  and (s.starts_at is null or s.starts_at <= now())
                  and (s.expires_at is null or s.expires_at > now())
           ),
           p.allow_follow,
           (
               select case
                          when count(*) = 0 then null
                          when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
                          when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
                          else 'vip'
                      end
                 from public.site_license_activations s
                 left join public.issued_keys k
                        on upper(k.license_key) = upper(s.license_key)
                where s.user_id = p.id
                  and s.removed_at is null
                  and (s.starts_at is null or s.starts_at <= now())
                  and (s.expires_at is null or s.expires_at > now())
                  and not exists (
                      select 1 from public.issued_keys x
                       where upper(x.license_key) = upper(s.license_key) and x.revoked
                  )
           )
      from public.profiles p
      join auth.users u on u.id = p.id
     where lower(coalesce(nullif(p.username, ''), u.raw_user_meta_data->>'display_name', '')) like needle || '%'
       and p.id <> auth.uid()
     order by 2
     limit 12;
end;
$$;

grant execute on function public.search_users(text) to authenticated;
-- 公开资料页也返回会员档位
create or replace function public.public_profile(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    target  uuid;
    name    text;
    avatar  text;
    allow   boolean;
    pro     boolean;
    tier    text;
    payload jsonb;
begin
    select p.id,
           coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'display_name', ''), 'unnamed'),
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
           p.allow_follow
      into target, name, avatar, allow
      from public.profiles p
      join auth.users u on u.id = p.id
     where lower(coalesce(nullif(p.username, ''), u.raw_user_meta_data->>'display_name', ''))
           = lower(trim(coalesce(p_username, '')))
     limit 1;

    if target is null then
        return jsonb_build_object('ok', false, 'reason', 'not-found');
    end if;

    pro := exists (
        select 1 from public.site_license_activations s
         where s.user_id = target
           and s.removed_at is null
           and (s.starts_at is null or s.starts_at <= now())
           and (s.expires_at is null or s.expires_at > now())
    );

    select case
               when count(*) = 0 then null
               when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
               when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
               else 'vip'
           end
      into tier
      from public.site_license_activations s
      left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
     where s.user_id = target
       and s.removed_at is null
       and (s.starts_at is null or s.starts_at <= now())
       and (s.expires_at is null or s.expires_at > now())
       and not exists (
           select 1 from public.issued_keys x
            where upper(x.license_key) = upper(s.license_key) and x.revoked
       );

    payload := jsonb_build_object(
        'ok', true,
        'id', target,
        'username', name,
        'avatar', avatar,
        'pro', pro,
        'tier', tier,
        'allow_follow', allow,
        'followers', (select count(*) from public.follows where followee = target),
        'following', (select count(*) from public.follows where follower = target),
        'trees_made', (select count(*) from public.tree_trees where owner_id = target),
        'trees_played', (select count(*) from public.tree_plays where player_id = target),
        'apps', coalesce((select jsonb_agg(distinct a.product)
                            from public.license_activations a
                           where a.user_id = target), '[]'::jsonb),
        'arcade', coalesce((select jsonb_object_agg(t.test, t.value)
                              from (select distinct on (test) test, value
                                      from public.benchmark_scores
                                     where user_id = target
                                     order by test, value) t), '{}'::jsonb)
    );

    return payload;
end;
$$;

grant execute on function public.public_profile(text) to anon, authenticated;
