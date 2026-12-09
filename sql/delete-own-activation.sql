-- 允许用户删除自己的网站授权（否则 Settings 里的 Remove 只是界面移除，数据库里还在）
alter table public.site_license_activations enable row level security;

drop policy if exists "site activation own delete" on public.site_license_activations;
create policy "site activation own delete" on public.site_license_activations
    for delete to authenticated using (auth.uid() = user_id);

grant delete on public.site_license_activations to authenticated;

-- 账号绑定的 key 也允许清掉
grant delete on public.user_site_license to authenticated;

drop policy if exists "user site licence own delete" on public.user_site_license;
create policy "user site licence own delete" on public.user_site_license
    for delete to authenticated using (auth.uid() = user_id);
