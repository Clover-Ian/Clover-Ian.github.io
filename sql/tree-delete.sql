-- 允许作者删除自己的树（玩家的成绩会随外键一起删掉）
drop policy if exists "tree delete" on public.tree_trees;
create policy "tree delete" on public.tree_trees
    for delete to authenticated
    using (auth.uid() = owner_id);

grant delete on public.tree_trees to authenticated;
