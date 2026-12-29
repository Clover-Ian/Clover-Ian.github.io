-- Follow is always available now. Remove the old opt-out guard, make every
-- existing profile followable, and retire the setter used by the removed UI.
begin;

update public.profiles
   set allow_follow = true
 where allow_follow is distinct from true;

create or replace function public.follow_user(p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'reason', 'signin');
    end if;
    if p_target = auth.uid() then
        return jsonb_build_object('ok', false, 'reason', 'self');
    end if;
    if not exists (select 1 from auth.users where id = p_target) then
        return jsonb_build_object('ok', false, 'reason', 'not-found');
    end if;

    insert into public.follows (follower, followee)
    values (auth.uid(), p_target)
    on conflict do nothing;

    return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.follow_user(uuid) to authenticated;

drop function if exists public.set_allow_follow(boolean);

commit;
