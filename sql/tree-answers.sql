-- 记录每个玩家每道题选了什么
alter table public.tree_plays
    add column if not exists answers jsonb;

create or replace function public.tree_submit(
    p_code text,
    p_name text,
    p_score int,
    p_total int,
    p_answers jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    better int;
    total int;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'reason', 'signin');
    end if;

    if not exists (select 1 from public.tree_trees t where upper(t.code) = upper(p_code)) then
        return jsonb_build_object('ok', false, 'reason', 'not-found');
    end if;

    insert into public.tree_plays (tree_code, player_id, name, score, total, answers)
    values (upper(p_code), auth.uid(), left(trim(p_name), 20),
            greatest(0, p_score), greatest(1, p_total), p_answers);

    select count(*) into better
      from public.tree_plays
     where tree_code = upper(p_code) and score > greatest(0, p_score);

    select count(*) into total from public.tree_plays where tree_code = upper(p_code);

    return jsonb_build_object('ok', true, 'rank', better + 1, 'played', total);
end;
$$;

grant execute on function public.tree_submit(text, text, int, int, jsonb) to authenticated;
