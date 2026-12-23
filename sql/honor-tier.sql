-- VIP / SVIP / IYSVIP are honorary account labels, not a limit on how many
-- products a key can unlock. Product access stays in issued_keys.products.
-- This derives the account label from every active product licence (site
-- licences included), so an SVIP can have only one app Pro and a VIP can have
-- several apps or all of them.

create or replace function public.membership_tier_for(p_user uuid)
returns text
language sql
security definer
set search_path = public
as $$
    select case
               when count(*) = 0 then null
               when bool_or(lower(coalesce(t.tier, 'vip')) = 'iysvip') then 'iysvip'
               when bool_or(lower(coalesce(t.tier, 'vip')) = 'svip') then 'svip'
               else 'vip'
           end
      from (
            select k.tier
              from public.site_license_activations s
              join public.issued_keys k
                on upper(k.license_key) = upper(s.license_key)
             where s.user_id = p_user
               and s.removed_at is null
               and (s.starts_at is null or s.starts_at <= now())
               and (s.expires_at is null or s.expires_at > now())
               and not k.revoked
            union all
            select k.tier
              from public.license_activations la
              join public.issued_keys k
                on upper(k.license_key) = upper(la.license_key)
             where la.user_id = p_user
               and la.removed_at is null
               and la.product <> 'clover-ian.github.io'
               and la.product !~* 'auto.?click'
               and not k.revoked
               and (k.days = 0 or la.activated_at + make_interval(days => k.days) > now())
      ) t;
$$;

revoke all on function public.membership_tier_for(uuid) from public;
grant execute on function public.membership_tier_for(uuid) to authenticated;

-- Website account nav / account profile.
create or replace function public.my_tier()
returns text
language sql
security definer
set search_path = public, auth
as $$
    select public.membership_tier_for(auth.uid());
$$;

grant execute on function public.my_tier() to authenticated;

-- Search results carry the same honorary label.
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
           public.membership_tier_for(p.id)
      from public.profiles p
      join auth.users u on u.id = p.id
     where lower(coalesce(nullif(p.username, ''), u.raw_user_meta_data->>'display_name', '')) like needle || '%'
       and p.id <> auth.uid()
     order by 2
     limit 12;
end;
$$;

grant execute on function public.search_users(text) to authenticated;

-- Public profile: keep pro = site licence, but tier = honorary account label
-- from every active product licence. IYS User reads this public_profile.tier.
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

    tier := public.membership_tier_for(target);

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
