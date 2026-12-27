# 密钥说明

**不要把 API key 写进任何 HTML / JS 文件。**

当前的 key 只应保存在：

```bash
supabase secrets set RELAY_KEY=sk-...
supabase secrets set RELAY_MODEL=deepseek-flash
supabase secrets set RELAY_BASE=https://api.deepseek.com/v1
```

The shared model list now uses DeepSeek's official names:
`deepseek-flash` and `deepseek-v4-pro`.

If the key is instead from RelayDock, keep:
`RELAY_BASE=https://relaydock.omnis.com.cn/v1`.
In both cases, do not use the retired aliases such as `deepseek-v4.1-flash`
or `glm-5.3-flash` for the shared-key model picker.

然后部署代理：

```bash
supabase functions deploy critter
```

前端调用：

```
https://qbkfdhmjogdwtjovqzaw.supabase.co/functions/v1/critter
```

如果 key 泄露（例如贴到聊天里），立刻去平台后台重置。
