-- IYS User profile → everything that user has done around IYS.
-- Run once in Supabase → SQL Editor.
--
-- Notes:
--   • This is public profile data; no emails, license keys or private messages.
--   • Download history starts only after this is applied: earlier downloads were
--     never logged and cannot be recovered.
--   • IYM AutoClicker is intentionally left out of the software list.
--   • Also repairs auth users that never got a profiles row (e.g. User).

-- 1) Downloads: one row per signed-in click (software or Mac guide).
create table if not exists public.user_downloads (
    id          bigserial primary key,
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    kind        text not null check (kind in ('software', 'guide')),
    target      text not null default '',
    label       text not null default '',
    created_at  timestamptz not null default now()
);

create index if not exists user_downloads_user_created_idx
    on public.user_downloads (user_id, created_at desc);

alter table public.user_downloads enable row level security;

drop policy if exists "user downloads insert own" on public.user_downloads;
create policy "user downloads insert own" on public.user_downloads
    for insert to authenticated with check (user_id = auth.uid());

grant insert on public.user_downloads to authenticated;
grant usage, select on sequence public.user_downloads_id_seq to authenticated;

-- 2) Backfill the profiles rows that were never written (User, Dinolian, 废物).
--    Search and the profile page start from public.profiles, which is why a
--    confirmed auth account can be missing from People search until this runs.
insert into public.profiles (id, username)
select u.id,
       coalesce(nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
                nullif(trim(u.raw_user_meta_data->>'username'), ''),
                'user-' || left(u.id::text, 8))
  from auth.users u
  left join public.profiles p on p.id = u.id
 where p.id is null
on conflict do nothing;

-- 3) Everything a public profile can show.  One round trip, all public data.
create or replace function public.public_user_activity(p_username text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
    v_target uuid;
begin
    select u.id into v_target
      from auth.users u
      left join public.profiles p on p.id = u.id
     where lower(coalesce(nullif(p.username, ''), nullif(u.raw_user_meta_data->>'display_name', ''), ''))
           = lower(trim(coalesce(p_username, '')))
     limit 1;

    if v_target is null then
        return jsonb_build_object('ok', false, 'reason', 'not-found');
    end if;

    return jsonb_build_object(
        'ok', true,
        'id', v_target,
        'joined_at', (select created_at from auth.users where id = v_target),

        -- Trees they published, including their share code.
        'trees', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'code', t.code,
                       'host', t.host_name,
                       'question_count', jsonb_array_length(coalesce(t.questions, '[]'::jsonb)),
                       'plays', (select count(*) from public.tree_plays tp
                                  where upper(tp.tree_code) = upper(t.code)),
                       'created_at', t.created_at)
                   order by t.created_at desc)
              from public.tree_trees t
             where t.owner_id = v_target
        ), '[]'::jsonb),

        -- Trees they played.
        'tree_plays', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', x.id,
                       'tree_code', x.tree_code,
                       'host', x.host_name,
                       'score', x.score,
                       'total', x.total,
                       'created_at', x.created_at)
                   order by x.created_at desc)
              from (
                  select tp.id, tp.tree_code, tp.score, tp.total, tp.created_at, t.host_name
                    from public.tree_plays tp
                    left join public.tree_trees t on upper(t.code) = upper(tp.tree_code)
                   where tp.player_id = v_target
              ) x
        ), '[]'::jsonb),

        -- Community: posts, replies and likes.
        'community_posts', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', p.id,
                       'title', p.title,
                       'topic', p.topic,
                       'body', p.body,
                       'created_at', p.created_at,
                       'likes', (select count(*) from public.community_likes cl where cl.post_id = p.id),
                       'comments', (select count(*) from public.community_comments cc where cc.post_id = p.id))
                   order by p.created_at desc)
              from public.community_posts p
             where p.user_id = v_target
        ), '[]'::jsonb),

        'community_comments', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', c.id,
                       'post_id', c.post_id,
                       'post_title', p.title,
                       'body', c.body,
                       'created_at', c.created_at)
                   order by c.created_at desc)
              from public.community_comments c
              left join public.community_posts p on p.id = c.post_id
             where c.user_id = v_target
        ), '[]'::jsonb),

        'community_likes', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'post_id', l.post_id,
                       'post_title', p.title,
                       'created_at', l.created_at)
                   order by l.created_at desc)
              from public.community_likes l
              left join public.community_posts p on p.id = l.post_id
             where l.user_id = v_target
        ), '[]'::jsonb),

        -- IYS Arcade: best score per test. Scores written before the shared
        -- leaderboard still live in auth.users.user_metadata.benchmark, so
        -- merge both sources. Lower is better for reaction/aim; higher is
        -- better for everything else. Click is split into 10s / 60s.
        'arcade', coalesce((
            with raw as (
                select
                    case when b.test = 'click'
                         then 'click:' || coalesce(nullif(b.detail->>'seconds', ''), '10')
                         else b.test end as test,
                    b.value::double precision as value,
                    b.created_at
                  from public.benchmark_scores b
                 where b.user_id = v_target
                   and b.value > 0
                union all
                select m.key::text,
                       m.value::double precision,
                       null::timestamptz
                  from auth.users u
                  cross join lateral jsonb_each_text(
                      coalesce(u.raw_user_meta_data->'benchmark', '{}'::jsonb)
                  ) m
                 where u.id = v_target
                   and m.value ~ '^[0-9]+([.][0-9]+)?$'
                   and m.value::double precision > 0
            )
            select jsonb_agg(jsonb_build_object(
                       'test', x.test,
                       'value', x.value,
                       'created_at', x.created_at)
                   order by x.test)
              from (
                  select distinct on (raw.test) raw.test, raw.value, raw.created_at
                    from raw
                   order by raw.test,
                            case when raw.test in ('reaction', 'aim') then raw.value end asc,
                            case when raw.test not in ('reaction', 'aim') then raw.value end desc,
                            raw.created_at desc nulls last
              ) x
        ), '[]'::jsonb),

        -- IYS Software activated with this account. IYM AutoClicker is excluded.
        'software', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'product', x.product,
                       'first_at', x.first_at,
                       'last_at', x.last_at,
                       'tier', x.tier)
                   order by x.last_at desc)
              from (
                  select la.product,
                         min(la.activated_at) as first_at,
                         max(la.activated_at) as last_at,
                         case
                             when bool_or(coalesce(k.tier, 'vip') = 'iysvip') then 'iysvip'
                             when bool_or(coalesce(k.tier, 'vip') = 'svip') then 'svip'
                             else 'vip'
                         end as tier
                    from public.license_activations la
                    left join public.issued_keys k
                      on upper(k.license_key) = upper(la.license_key)
                   where la.user_id = v_target
                     and la.product !~* 'auto.?click'
                   group by la.product
              ) x
        ), '[]'::jsonb),

        -- Software / Mac guide downloads (after this SQL is applied).
        'downloads', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', d.id,
                       'kind', d.kind,
                       'target', d.target,
                       'label', d.label,
                       'created_at', d.created_at)
                   order by d.created_at desc)
              from public.user_downloads d
             where d.user_id = v_target
        ), '[]'::jsonb)
    );
end;
$$;

grant execute on function public.public_user_activity(text) to anon, authenticated;
