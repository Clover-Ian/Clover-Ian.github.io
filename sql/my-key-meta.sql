-- 当前用户能在 Settings 里看到的 key 附加信息（备注里的订单号等）
create or replace function public.my_key_meta()
returns table (
    license_key text,
    days        int,
    note        text
)
language sql
security definer
set search_path = public
as $$
    select k.license_key,
           k.days,
           coalesce(nullif(n.note, ''), k.note, '') as note
      from public.site_license_activations s
      left join public.issued_keys k on upper(k.license_key) = upper(s.license_key)
      left join public.key_notes n on upper(n.license_key) = upper(s.license_key)
     where s.user_id = auth.uid();
$$;

grant execute on function public.my_key_meta() to authenticated;
