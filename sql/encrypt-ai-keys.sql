-- 把用户自己的 AI API key 加密存储（静态加密），读出时自动解密
-- 前端代码不用改：public.user_ai_settings 变成一个带 INSTEAD OF 触发器的视图。

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table if not exists private.ai_secret (
    id     int primary key,
    secret text not null
);

insert into private.ai_secret (id, secret)
select 1, encode(gen_random_bytes(32), 'hex')
where not exists (select 1 from private.ai_secret where id = 1);

revoke all on private.ai_secret from anon, authenticated;
grant usage on schema private to postgres;

create or replace function private.encrypt_key(p_text text)
returns bytea
language sql
security definer
set search_path = private, public, extensions
as $$
    select case when p_text is null or p_text = '' then null
                else extensions.pgp_sym_encrypt(p_text, (select secret from private.ai_secret where id = 1))
           end;
$$;

create or replace function private.decrypt_key(p_blob bytea)
returns text
language sql
security definer
set search_path = private, public, extensions
as $$
    select case when p_blob is null then null
                else extensions.pgp_sym_decrypt(p_blob, (select secret from private.ai_secret where id = 1))
           end;
$$;

-- 1) 原表改名，加加密列
do $$
begin
    if exists (select 1 from information_schema.tables
                where table_schema = 'public' and table_name = 'user_ai_settings'
                  and table_type = 'BASE TABLE') then
        alter table public.user_ai_settings rename to user_ai_settings_enc;
    end if;
end $$;

alter table public.user_ai_settings_enc
    add column if not exists api_key_enc bytea;

-- 2) 把已有的明文 key 加密
update public.user_ai_settings_enc
   set api_key_enc = private.encrypt_key(api_key),
       api_key     = null
 where api_key is not null and api_key_enc is null;

-- 3) 建视图（前端仍旧读写这个名字）
drop view if exists public.user_ai_settings;

create view public.user_ai_settings
with (security_invoker = true)
as
select id,
       user_id,
       label,
       private.decrypt_key(api_key_enc) as api_key,
       base_url,
       model,
       created_at,
       updated_at
  from public.user_ai_settings_enc;

grant select, insert, update, delete on public.user_ai_settings to authenticated;

-- 4) 写入时加密
create or replace function private.ai_settings_insert()
returns trigger
language plpgsql
security definer
set search_path = private, public, extensions
as $$
begin
    insert into public.user_ai_settings_enc
        (id, user_id, label, api_key_enc, base_url, model, created_at, updated_at)
    values (
        coalesce(new.id, gen_random_uuid()),
        coalesce(new.user_id, auth.uid()),
        new.label,
        private.encrypt_key(new.api_key),
        new.base_url,
        new.model,
        coalesce(new.created_at, now()),
        now()
    );
    return new;
end;
$$;

create or replace function private.ai_settings_update()
returns trigger
language plpgsql
security definer
set search_path = private, public, extensions
as $$
begin
    update public.user_ai_settings_enc
       set label       = new.label,
           base_url    = new.base_url,
           model       = new.model,
           api_key_enc = case when new.api_key is not null and new.api_key <> ''
                              then private.encrypt_key(new.api_key)
                              else api_key_enc end,
           updated_at  = now()
     where id = old.id;
    return new;
end;
$$;

create or replace function private.ai_settings_delete()
returns trigger
language plpgsql
security definer
set search_path = private, public, extensions
as $$
begin
    delete from public.user_ai_settings_enc where id = old.id;
    return old;
end;
$$;

drop trigger if exists ai_settings_insert on public.user_ai_settings;
create trigger ai_settings_insert
    instead of insert on public.user_ai_settings
    for each row execute function private.ai_settings_insert();

drop trigger if exists ai_settings_update on public.user_ai_settings;
create trigger ai_settings_update
    instead of update on public.user_ai_settings
    for each row execute function private.ai_settings_update();

drop trigger if exists ai_settings_delete on public.user_ai_settings;
create trigger ai_settings_delete
    instead of delete on public.user_ai_settings
    for each row execute function private.ai_settings_delete();
