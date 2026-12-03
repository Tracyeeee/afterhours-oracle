# Cloudflare 部署

完整网站：https://afterhours-oracle.oracle-cloudflare.workers.dev/

Workers 同时提供 `../dist` 静态页面与 Express `/api` 接口，D1 保存匿名会话、抽牌结果、翻牌状态和重试请求编号。支付功能尚未启用。原 Node.js + SQLite 本地启动方式仍可使用。

## 更新发布

在本目录执行：

```powershell
npm ci
npm --prefix ../server ci
npx wrangler login
npx wrangler d1 migrations apply DB --remote
npm run deploy
```

`wrangler.jsonc` 绑定当前账号的 `afterhours-oracle` 数据库。迁移到其他账号时先创建自己的 D1，再更新 `database_id`；不要删除已有数据库。

## 本地验证

```powershell
npx wrangler deploy --dry-run --outdir build
npm test
npx wrangler d1 migrations apply DB --local
npx wrangler dev --var LOCAL_DEV:true
```

测试使用隔离的本地 D1。`LOCAL_DEV` 只用于本地非 HTTPS 调试，线上不要配置它。后端原有测试在 `../server` 运行 `npm test`。

## 使用与数据

- 每日／每周结果固定，此刻抽牌允许多次。请求失败后用同一请求编号重试。
- 当前记录存储在 D1；身份依赖当前浏览器的 30 天匿名 Cookie，更换浏览器、清除 Cookie 或会话过期后不会自动恢复。
- 旧版浏览器存档保留在原网址、原浏览器中，不自动跨域上传。新网址的缓存与原网址互相隔离。
- `workers.dev` 是 Cloudflare 免费域名，无需购买域名即可分享；不同网络的可达性可能不同。本次发布成功，但部署环境对该域名的 DNS／TLS 访问异常，未完成公网浏览器端到端验收。
- 不提交 `.wrangler`、`build`、`node_modules`、OAuth 凭证、支付配置或数据库文件。
