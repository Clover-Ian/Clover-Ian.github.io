-- IYS Software (reviewer app) — passcode RPCs, matching IYS User / IYS Pro.
--
-- IYS User and IYS Pro have no sign-in screen: they read the admin passcode from
-- ~/.iys/admin-passcode and call security-definer RPCs.  IYS Software does the
-- same.  Run this file once in Supabase → SQL Editor.
--
-- The passcode itself is not written here.  Both functions check the existing
-- public.passcode_allows() helper, which the rotate-passcode script keeps in
-- sync with the current admin passcode.

-- 1. List every submission for the reviewer app.
create or replace function public.software_admin_list(p_passcode text)
returns setof public.software_submissions
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not public.passcode_allows(p_passcode, 'read') then
        return;
    end if;

    return query
        select *
          from public.software_submissions
         order by created_at desc
         limit 500;
end;
$$;

grant execute on function public.software_admin_list(text) to anon, authenticated;

-- 2. Approve / reject / unpublish a submission.
create or replace function public.software_admin_set_status(
    p_passcode text,
    p_id uuid,
    p_status text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.passcode_allows(p_passcode, 'write') then
        return false;
    end if;
    if p_status not in ('pending', 'approved', 'rejected') then
        return false;
    end if;

    update public.software_submissions
       set status = p_status,
           reviewed_at = case when p_status = 'pending' then null else now() end
     where id = p_id;

    return found;
end;
$$;

grant execute on function public.software_admin_set_status(text, uuid, text) to anon, authenticated;

-- 3. Reviewer downloads without a sign-in session.
-- The reviewer app is not authenticated, so pending installers must be reachable
-- through the Storage public-object endpoint.  They stay unlisted: the public
-- shelf and the table RLS only ever expose approved rows, and every file path
-- contains two random UUIDs (owner id + submission id), so a pending file cannot
-- be discovered from the site.  Public object URLs are only useful to someone
-- who already knows the exact path.
update storage.buckets
   set public = true
 where id = 'software-submissions';

-- 4. Keep the old direct-table policies working for the website.
-- (No change needed; the site still reads approved rows and signs URLs as before.)
