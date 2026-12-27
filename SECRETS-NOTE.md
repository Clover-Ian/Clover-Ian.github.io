# 密钥说明

**不要把 API key 写进任何 HTML / JS 文件。**

当前的 key 只应保存在：

```bash
supabase secrets set RELAY_KEY=sk-...        # 默认：IYS
supabase secrets set RELAY_KEY_BACKUP=sk-... # 备用：IYS-VIP
supabase secrets set RELAY_MODEL=deepseek-v4.1-flash
supabase secrets set RELAY_BASE=https://relaydock.omnis.com.cn/v1
```

然后部署代理:

```bash
supabase functions deploy IYS
```

前端调用:

```
https://qbkfdhmjogdwtjovqzaw.supabase.co/functions/v1/IYS
```

如果 key 泄露（例如贴到聊天里），立刻去平台后台重置。

共享 AI 的主备 key：先用 `IYS`（`RELAY_KEY`），遇到 401/403/408/409/429/5xx 或超时会尝试 `IYS-VIP`（`RELAY_KEY_BACKUP`）。
`RELAY_BASE` = https://relaydock.omnis.com.cn/v1。

备用 `IYS-VIP` 只对以下模型生效（与主 key 的交集）：
`deepseek-v4-pro`、`deepseek-v4.1-flash`、`glm-5.3`、`glm-5.3-flash`、`kimi-k3.1-pro`。
其它模型（如 `qwen4_max`、`grok-*`、`mimo-*`）仍然只用主 key，主 key 失败时不会切到备用。

IYS PDF 4.0.7 起 POST 会带 `x-iys-client: iys-pdf` 和版本头；Edge Function 会拒绝旧版 PDF 的 AI 请求（426），网站请求带 Origin 不受影响。
