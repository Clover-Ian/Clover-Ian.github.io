# SQL 迁移清单

按"是否已经在线"排列。`sql/verify.sql` 可以在 Supabase SQL Editor 里一次检查全部函数是否存在。

## 已确认在线（2026-12-23 探测）

| 文件 | 作用 | 验证方式 |
| --- | --- | --- |
| `honor-tier.sql` | 档位改为名誉标签：`membership_tier_for`，并更新 `my_tier`、`public_profile`、`search_users` 的 tier（不再只看网站 licence） | `select membership_tier_for(auth.uid());` |
| `xmas-codes.sql` | 圣诞码：`xmas_codes` 表、`xmas_claim()`、`xmas_remaining()` | `select count(*) from xmas_codes;` |
| `tree-answers.sql` | 逐题对错：`tree_plays.answers`、新版 `tree_submit(...)` | `select answers from tree_plays limit 1;` |
| `pro-users.sql` | 排行榜 PRO 角标：`pro_users(uuid[])` | `select * from pro_users(array[]::uuid[]);` |
| `admin-issued.sql` | Unused 列表 / 指派 / 清空：`admin_issued_keys` `admin_assign_key` `admin_delete_issued` `admin_delete_unused` | `select admin_issued_keys('...');` |
| `admin-delete-key.sql` | 永久删除激活：`admin_delete_key` | `select admin_delete_key('passcode','IYS-X');` |
| `my-key-meta.sql` | Settings 的 Order 列：`my_key_meta()` | `select * from my_key_meta();` |
| `admin-pro-users.sql` | IYS User 的 Pro 列：`admin_pro_users(passcode)` | `select * from admin_pro_users('passcode');` |
| `assign-queue.sql` | 直接发 key 时排队（覆盖 `admin_assign_key`） | 发一把 key 看 `starts_at` 是否在未来 |
| `one-key-one-account.sql` | **已在线（2026-12-24 验证）**：一把 key 整账号只认最早 owner；verify_key / activate_site_license 对另一个账号都返回 taken。**排队修复后需整份重新执行一次**（旧版 activate_site_license 漏写 starts_at） | B552 只剩 Milo；Clover 调 verify_key → taken；再激活网站 key 看 Starts in / Queued |

## 需要处理

| 文件 | 问题 | 处理 |
| --- | --- | --- |
| `encrypt-ai-keys.sql` | 首次执行报 `pgp_sym_encrypt does not exist`（Supabase 把 pgcrypto 装在 `extensions`） | 已修正为 `extensions.pgp_sym_*`，重新整段执行 |
| `tree-answers.sql` | 新旧 `tree_submit` 同时存在 → PostgREST 返回 **300 多个候选** | 执行下面的删除语句 |

```sql
-- 删除旧的四参数版本，只保留带 p_answers 的新版
drop function if exists public.tree_submit(text, text, integer, integer);
```

## 探测脚本

```bash
K=sb_publishable_n04Iayrnlhn4aznjtLa0Rg_gSJqdBTS
probe() { curl -s -o /dev/null -w "%{http_code}" -X POST \
  "https://qbkfdhmjogdwtjovqzaw.supabase.co/rest/v1/rpc/$1" \
  -H "apikey: $K" -H "Authorization: Bearer $K" \
  -H "Content-Type: application/json" -d "$2"; }

probe pro_users '{"p_ids":[]}'
probe admin_issued_keys '{"p_passcode":"x"}'
```

## 管理员口令（重要）

口令目前以明文形式出现在历史 SQL 与两个 App 的源码里。处理方式：

```bash
./scripts/rotate-admin-passcode.sh
```

脚本会：

1. 生成新口令（`iys-pro-<32 hex>`）
2. 写入 `~/.iys/admin-passcode`（权限 600，不进仓库）
3. 打印一段 SQL：在 Supabase SQL Editor 执行后，库里所有 `admin_*` 函数的口令会一次性替换

两个 Mac App 现在优先从 `~/.iys/admin-passcode` 读取口令，其次读环境变量 `IYS_ADMIN_PASSCODE`，最后才回退到内置旧值。所以执行完 SQL 后重启 App 即可。

## 管理员口令（重要）

口令目前以明文形式出现在历史 SQL 与两个 App 的源码里。处理方式：

```bash
../scripts/rotate-admin-passcode.sh
```

脚本会：

1. 生成新口令（`iys-pro-<32 hex>`）
2. 写入 `~/.iys/admin-passcode`（权限 600，不进仓库）
3. 打印一段 SQL：在 Supabase SQL Editor 执行后，库里所有包含旧口令的函数会一次性替换

两个 Mac App 现在优先从 `~/.iys/admin-passcode` 读取口令，其次读环境变量 `IYS_ADMIN_PASSCODE`，最后才回退到内置旧值。执行完 SQL 后重启 App 即可。
