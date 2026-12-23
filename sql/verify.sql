-- 一次检查所有自定义函数是否存在（在 Supabase SQL Editor 里跑）
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in (
       'xmas_claim','xmas_remaining','tree_submit','tree_create',
       'pro_users','admin_issued_keys','admin_assign_key','admin_delete_issued',
       'admin_delete_unused','admin_delete_key','my_key_meta','admin_pro_users',
       'membership_tier_for',
       'activate_site_license','site_key_state','leaderboard_names','delete_my_account'
   )
 order by p.proname;
