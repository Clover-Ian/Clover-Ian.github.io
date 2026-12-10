-- Hide 状态存到独立表，admin_activations 负责返回
create table if not exists public.hidden_activations (
    license_key text not null,
    product     text not null,
    hidden      boolean not null default true,
    primary key (license_key, product)
);

alter table public.hidden_activations enable row level security;
revoke all on public.hidden_activations from anon, authenticated;

create or replace function public.admin_hide_activation(
    p_passcode text,
    p_key text,
    p_product text,
    p_hidden boolean
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_passcode <> 'iys-pro-00a3ae0d26e8959c0f5759b05a2d71ca' then
        return false;
    end if;

    insert into public.hidden_activations (license_key, product, hidden)
    values (p_key, p_product, p_hidden)
    on conflict (license_key, product) do update
        set hidden = excluded.hidden;

    return true;
end;
$$;

grant execute on function public.admin_hide_activation(text, text, text, boolean) to anon, authenticated;

drop function if exists public.admin_activations(text);

create or replace function public.admin_activations(p_passcode text)
returns table (
    license_key  text,
    product      text,
    activated_at timestamptz,
    user_id      uuid,
    email        text,
    name         text,
    avatar_url   text,
    note         text,
    days         int,
    expires_at   timestamptz,
    starts_at    timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
    if p_passcode <> 'iys-pro-00a3ae0d26e8959c0f5759b05a2d71ca' then
        return;
    end if;

    return query
    select a.license_key,
           a.product,
           a.activated_at,
           a.user_id,
           u.email::text,
           coalesce(nullif(pr.username, u.email::text),
                    nullif(u.raw_user_meta_data->>'display_name', u.email::text),
                    u.raw_user_meta_data->>'username',
                    '—'),
           coalesce(u.raw_user_meta_data->>'avatar_url',
                    u.raw_user_meta_data->>'picture'),
           coalesce(nullif(n.note, ''), k.note, ''),
           k.days,
           coalesce(sl.expires_at,
                    case when k.days is null then null
                         when k.days = 0 then null
                         else a.activated_at + make_interval(days => k.days) end),
           coalesce(sl.starts_at, a.activated_at)
      from public.license_activations a
      left join public.site_license_activations sl
             on sl.license_key = a.license_key
            and a.product = 'clover-ian.github.io'
      join auth.users u on u.id = a.user_id
      left join public.profiles pr on pr.id = a.user_id
      left join public.key_notes n on n.license_key = a.license_key
      left join public.issued_keys k on k.license_key = a.license_key
      left join public.hidden_activations h
             on h.license_key = a.license_key and h.product = a.product
     order by a.activated_at desc
     limit 500;
end;
$$;


grant execute on function public.admin_activations(text) to anon, authenticated;
