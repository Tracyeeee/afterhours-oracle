# Cloudflare 部署

完整网站：https://afterhours-oracle.pages.dev/

当前主入口为 Cloudflare Pages 高级模式，直接运行与 Workers 相同的完整后端，绑定原来的 D1 数据库。原 Workers 入口保留，但其 `workers.dev` 域名在当前网络下无法访问。

Workers 同时提供 `../dist` 静态页面与 Express `/api` 接口，D1 保存匿名会话、抽牌结果、翻牌状态和重试请求编号。支付功能尚未启用。原 Node.js + SQLite 本地启动方式仍可使用。

## 更新发布

在本目录执行：

```powershell
npm ci
npm --prefix ../server ci
npx wrangler login
npx wrangler d1 migrations apply DB --remote
npm run deploy:pages
```

首次使用 CLI 发布 Pages 时，Wrangler 登录需要 Pages Write 权限。Pages 配置位于 `pages/wrangler.jsonc`；`build:pages` 将现有 Worker 和公开静态资源构建到被 Git 忽略的 `.wrangler/pages-output`。只有这份输出用于 Pages 部署，凭证、数据库和本地配置不进入发布包。原 Workers 入口仍可用 `npm run deploy` 更新。

两份配置绑定当前账号同一个 `afterhours-oracle` 数据库。迁移到其他账号时先创建自己的 D1，再更新 `database_id`；不要删除已有数据库。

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
- 新 Pages 主入口无需购买域名即可分享。已验证公网首页、HTTPS、安全 Cookie、封牌、翻牌、完整解读、同请求重试、每日固定结果、D1 历史和 CSRF 校验。
- 不同域名的 Cookie 和浏览器存储互相隔离。新地址首次访问建立新匿名会话；原记录仍在原数据库中，不会自动出现在新地址的会话里。
- 不提交 `.wrangler`、`build`、`node_modules`、OAuth 凭证、支付配置或数据库文件。
