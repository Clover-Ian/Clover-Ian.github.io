-- ============================================================
-- Christmas gift codes for IYM AutoClicker (single use)
-- ============================================================
create table if not exists public.xmas_codes (
    code       text primary key,
    claimed_by uuid references auth.users (id) on delete set null,
    claimed_at timestamptz,
    used_at    timestamptz
);

alter table public.xmas_codes enable row level security;

-- 只有本人能读到自己领的那一个；数量统计走 rpc
drop policy if exists "xmas read own" on public.xmas_codes;
create policy "xmas read own" on public.xmas_codes
    for select to authenticated
    using (claimed_by = auth.uid());

grant select on public.xmas_codes to authenticated;

-- 剩余数量（谁都能看）
create or replace function public.xmas_remaining()
returns int
language sql
security definer
set search_path = public
as $$
    select count(*)::int from public.xmas_codes where claimed_by is null;
$$;

grant execute on function public.xmas_remaining() to anon, authenticated;

-- 领取：原子操作，保证一个码只发一次、一个人只领一个
create or replace function public.xmas_claim()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
    mine public.xmas_codes;
begin
    if auth.uid() is null then
        return jsonb_build_object('ok', false, 'reason', 'signin');
    end if;

    -- 已经领过：把原来的还给他
    select * into mine from public.xmas_codes where claimed_by = auth.uid() limit 1;
    if found then
        return jsonb_build_object('ok', true, 'code', mine.code, 'again', true);
    end if;

    -- 领一个没用过的（并发下只会成功一次）
    update public.xmas_codes
       set claimed_by = auth.uid(), claimed_at = now()
     where code = (
        select code from public.xmas_codes
         where claimed_by is null
         order by code
         limit 1
         for update skip locked
     )
    returning * into mine;

    if mine.code is null then
        return jsonb_build_object('ok', false, 'reason', 'empty');
    end if;

    return jsonb_build_object('ok', true, 'code', mine.code, 'again', false);
end;
$$;

grant execute on function public.xmas_claim() to authenticated;

-- 种入 19 个未使用的码（第 20 个已被使用，不放进表里）
insert into public.xmas_codes (code) values
    ('christmas-sbhqcb5'),
    ('christmas-q6wbz6w'),
    ('christmas-373z4wh'),
    ('christmas-f5xk8gx'),
    ('christmas-qcjzb9y'),
    ('christmas-kmf9492'),
    ('christmas-9t4psaa'),
    ('christmas-4p6hbrw'),
    ('christmas-t27phy3'),
    ('christmas-sadfkfb'),
    ('christmas-t5p2swd'),
    ('christmas-ty2yfn3'),
    ('christmas-mjxjbs8'),
    ('christmas-52mwx9b'),
    ('christmas-cyf8gtr'),
    ('christmas-7y6nfj8'),
    ('christmas-b6xsagx'),
    ('christmas-522p6qd'),
    ('christmas-fhdp42w')
on conflict (code) do nothing;
