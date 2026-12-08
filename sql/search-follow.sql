-- 搜索 + 关注 + 公开资料

alter table public.profiles
    add column if not exists allow_follow boolean not null default true;

create table if not exists public.follows (
    follower   uuid not null references auth.users (id) on delete cascade,
    followee   uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (follower, followee),
    check (follower <> followee)
);

alter table public.follows enable row level security;

drop policy if exists "follows own read" on public.follows;
create policy "follows own read" on public.follows
    for select using (auth.uid() = follower or auth.uid() = followee);

grant select on public.follows to authenticated;

-- 按用户名搜索（前缀匹配，最多 12 个）
create or replace function public.search_users(p_query text)
returns table (
    user_id      uuid,
    username     text,
    avatar_url   text,
    is_pro       boolean,
    allow_follow boolean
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
           coalesce(u.raw_user_meta_data->>'avatar_url',
                    u.raw_user_meta_data->>'picture'),
           exists (
               select 1 from public.site_license_activations s
                where s.user_id = p.id
                  and (s.starts_at is null or s.starts_at <= now())
                  and (s.expires_at is null or s.expires_at > now())
           ),
           p.allow_follow
      from public.profiles p
      join auth.users u on u.id = p.id
     where lower(coalesce(nullif(p.username, ''), u.raw_user_meta_data->>'display_name', '')) like needle || '%'
       and p.id <> auth.uid()
     order by username
     limit 12;
end;
$$;

grant execute on function public.search_users(text) to authenticated;

create or replace function public.follow_user(p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    allowed boolean;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'reason', 'signin');
    end if;
    if p_target = auth.uid() then
        return jsonb_build_object('ok', false, 'reason', 'self');
    end if;

    select allow_follow into allowed from public.profiles where id = p_target;
    if allowed is distinct from true then
        return jsonb_build_object('ok', false, 'reason', 'closed');
    end if;

    insert into public.follows (follower, followee)
    values (auth.uid(), p_target)
    on conflict do nothing;

    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.unfollow_user(p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'reason', 'signin');
    end if;

    delete from public.follows
     where follower = auth.uid() and followee = p_target;

    return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.follow_user(uuid) to authenticated;
grant execute on function public.unfollow_user(uuid) to authenticated;

-- 设置是否允许被关注
create or replace function public.set_allow_follow(p_allow boolean)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
begin
    if auth.uid() is null then
        return false;
    end if;

    update public.profiles
       set allow_follow = coalesce(p_allow, true)
     where id = auth.uid();

    return true;
end;
$$;

grant execute on function public.set_allow_follow(boolean) to authenticated;

-- 公开资料 + 统计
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
           and (s.starts_at is null or s.starts_at <= now())
           and (s.expires_at is null or s.expires_at > now())
    );

    payload := jsonb_build_object(
        'ok', true,
        'id', target,
        'username', name,
        'avatar', avatar,
        'pro', pro,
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

-- 我关注了谁 / 谁关注了我
create or replace function public.my_following()
returns table (user_id uuid, username text, avatar_url text)
language sql
security definer
set search_path = public, auth
as $$
    select p.id,
           coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'display_name', ''), 'unnamed'),
           coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture')
      from public.follows f
      join public.profiles p on p.id = f.followee
      join auth.users u on u.id = p.id
     where f.follower = auth.uid()
     order by f.created_at desc
     limit 100;
$$;

grant execute on function public.my_following() to authenticated;


-- 把已有账号的 display_name 补进 profiles，这样搜索立刻有结果
insert into public.profiles (id, username)
select u.id, nullif(u.raw_user_meta_data->>'display_name', '')
  from auth.users u
 where coalesce(u.raw_user_meta_data->>'display_name', '') <> ''
on conflict (id) do update
    set username = excluded.username
  where public.profiles.username is null
     or public.profiles.username = '';
