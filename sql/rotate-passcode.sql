-- 把所有还在用旧口令的函数统一换成新口令
do $$
declare
    r    record;
    def  text;
begin
    for r in
        select p.oid
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.prokind = 'f'
           and p.prosrc like '%iys-pro-8074ed5a77cfe853%'
    loop
        def := pg_get_functiondef(r.oid);
        execute replace(def, 'iys-pro-8074ed5a77cfe853', 'iys-pro-00a3ae0d26e8959c0f5759b05a2d71ca');
    end loop;
end $$;

-- 确认没有遗漏（应返回 0）
select count(*) from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prosrc like '%iys-pro-8074ed5a77cfe853%';
