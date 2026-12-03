# Cloudflare Workers + D1

完整站点使用现有 `../dist` 页面和 `../server/src/app.js` Express API，D1 适配器使用原子批处理维护会话、抽牌、翻牌和请求去重。支付保持关闭。

## 安装及测试

分别在 `server/` 和 `cloudflare/` 执行 `npm ci`。然后在 `cloudflare/` 执行：

```text
npx wrangler deploy --dry-run --outdir build
npm test
```

测试使用本地 workerd 运行时和 D1 引擎，不读写远端数据库。原 Node.js 后端仍可通过 `server/` 下的 `npm start` 启动，数据库仍为原本地 SQLite，不会被迁移操作覆盖。

## 首次部署

1. 使用 `npx wrangler login` 在 Cloudflare 官方页面登录并授权。
2. 使用 `npx wrangler d1 create afterhours-oracle` 创建数据库；将实际数据库 ID 填入 `wrangler.jsonc` 的 `database_id`，替换初始的全零占位值。
3. 使用 `npx wrangler d1 migrations apply DB --remote` 创建表。迁移仅创建不存在的表和索引，不删除已有数据。
4. 使用 `npm run deploy` 发布。记录 CLI 实际返回的 `workers.dev` URL，并在该地址完成 API 和页面验证。

如果账号下已有同名资源，先确认其归属，避免覆盖其他项目。公网数据库是新建的；本机匿名会话和浏览器旧版记录不会自动跨网址转移。

仅前端 `dist/` 目录作为公开静态资源上传；支付宝 SDK、沙箱凭据、SQLite 数据库、`.env`、本地依赖及开发日志均不进入 Worker 包。

本地手动验证可先运行 `npx wrangler d1 migrations apply DB --local`，再运行 `npx wrangler dev --var LOCAL_DEV:true`。`LOCAL_DEV` 只用于本地 HTTP Cookie，不得配置到公网部署中；公网默认使用 Secure、HttpOnly、SameSite Cookie。
