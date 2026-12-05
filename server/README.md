# 运势牌后端

Node.js + Express + SQLite，复用 `../dist` 里的现有页面与牌库。当前完成后端基础，不包含收费商品、价格、下单入口或正式收款。

## 本地启动

需要 Node.js 24.13 或更高版本。首次安装依赖后启动：

```powershell
cd "C:\xyz\vibe coding\special gift\sites\afterhours-oracle\server"
npm ci
npm start
```

访问 <http://127.0.0.1:4200/>。健康检查为 <http://127.0.0.1:4200/api/health>。

开发时可用 `npm run dev`，修改后端文件后自动重启；测试使用 `npm test`。

可复制 `.env.example` 为 `.env` 调整端口、服务地址和数据库位置。数据库默认位于 `server/data/oracle.sqlite`，服务重启后数据仍保留。Node.js 24 的内置 SQLite 会输出实验性功能提示，不影响当前启动与测试。

## 当前接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/health` | 检查进程与数据库 |
| GET | `/api/config` | 玩法、时区、记录保留规则及支付关闭状态 |
| GET | `/api/decks` | 牌库公开信息，不包含具体解读 |
| GET | `/api/session` | 建立或复用当前浏览器会话，返回 CSRF 令牌 |
| POST | `/api/draws` | 抽牌，接收 `kind`、可选 `mood` |
| GET | `/api/draws?limit=30&offset=0` | 分页读取当前会话记录 |
| GET | `/api/draws/:id` | 读取自己的某张牌 |
| POST | `/api/draws/:id/reveal` | 翻开自己的牌，可重复调用 |

`kind` 支持 `daily`、`moment`、`weekly`；`mood` 支持 `default`、`happy`、`calm`、`anxious`、`angry`、`low`、`envious`、`regretful`。每周贵人不使用心情。每日和每周周期统一使用亚洲／上海时区。

先调用 `/api/session`，浏览器保存 HttpOnly Cookie，后续同源请求自动携带。所有写请求使用 `Content-Type: application/json`，并将会话接口返回的令牌放入 `X-CSRF-Token` 请求头。抽牌请求还必须携带 `Idempotency-Key`（16～80 位字母、数字、下划线或连字符）。同一次抽牌的全部重试使用同一个编号，新的抽牌才使用新编号；编号与用户、玩法、心情绑定，不能用于另一份请求。服务端不信任客户端传入的用户 ID、结果、价格或时间。

抽出但尚未翻开的记录只返回 ID、玩法、周期、抽牌时间和 `revealed: false`；翻牌后才返回完整解读，历史记录不会提前揭晓。每日／每周重复抽取返回同一记录，此刻抽牌每次独立。分别保留最近 7／30／4 条记录。

## 与现有页面的关系

新版牌库包含 96 组心情解读与 8 组贵人解读，结果页、详情与保存长图展示牌面主句和两段具体解读，不再展示结尾的反思问题。内容为预先编辑的牌库，按玩法与所选心情随机抽取，不是基于个人经历生成的心理判断。`contentVersion: 3` 标识新版结果；旧版快照继续保留，不在回看或升级时改写。历史接口中的 `action` 字段保留兼容，页面和导出图片不展示该字段。

从本后端打开首页后，抽牌、翻牌和当前记录全部调用服务端接口。服务器按原有规则保存结果快照和翻牌状态；客户端不在断网时生成替代牌面。现有洗牌、摇牌、抽出、翻面、放大与图片保存交互保留。

客户端用 `afterhours-oracle:v2:*` 保存服务器记录缓存和未确认抽牌请求。请求编号在发起抽牌前保存，服务器用 SQLite 请求账本去重；网络丢包、页面刷新甚至服务重启后，重试都会取回原记录。原记录超出保留范围时明确报错，不创建一张替代牌。浏览器禁止写入本机存储时，暂停新抽牌并提示处理，避免无法持久保存重试编号。

旧版 `afterhours-oracle:v1:daily/moment/weekly` 原样保留、不删除、不覆盖，也不自动上传。记录弹窗将它们标为“旧版记录 · 仅本机”，可独立查看和翻开旧版快照。不同网址的浏览器存储彼此隔离；迁移到新网址后，旧版存档需回原网址与原浏览器查看，这次不自动跨域迁移。

已打开的页面在离线时可以回看缓存中已经翻开的服务器牌面及旧版存档；尚未翻开的服务器牌需要联网取回。失败会显示重试按钮，网络恢复后重新同步记录。未确认请求遇到 Cookie 丢失或会话变更时不会自动在新身份下重放，需要用户明确点击“开始新会话”；原有缓存和旧版存档继续保留。

完整版本位于仓库的 `dist/` 与 `server/`，克隆后在 `server/` 运行上述命令即可。根目录的 GitHub Pages 演示版在后端公网部署前保持原样；不要把依赖 `/api` 的完整前端直接替换到没有后端的 GitHub Pages 首页。

当前使用浏览器匿名会话，有效期 30 天；它不等于注册账号。清除 Cookie、更换浏览器或会话过期后，无法通过当前机制恢复原记录。收费与跨设备权益需要后续设计正式的账号与恢复机制。

## 支付准备的边界

已安装支付宝官方 Node.js SDK，`src/alipay.js` 保留独立的 SDK 适配器。此前取得的沙箱配置只在本机 `.alipay-sandbox.json` 内，已加入 Git 忽略。

正常启动**不加载支付凭证、不注册支付／退款路由，也不需要支付账号或价格配置**。`/api/config` 始终返回 `paymentsEnabled: false`。支付集成和联调尚未完成，不代表可以正式收款。后续确定商品、价格、用户身份和部署环境后，再接订单、通知、主动查单和权益交付。

## 部署

Cloudflare Pages + D1 完整版本已发布到 <https://afterhours-oracle.pages.dev/>，作为当前可访问的主入口，继续使用原 D1 数据库。配置、更新命令与验证情况见 [Cloudflare 部署说明](../cloudflare/README.md)。以下是自建 Node.js 服务器的部署方式。

部署到支持长期运行 Node.js 服务和持久化磁盘的平台；GitHub Pages 不能运行这个后端。代码仍可托管在 GitHub。正式部署需设置：

```text
NODE_ENV=production
HOST=0.0.0.0
PUBLIC_BASE_URL=https://你的实际网站域名
DATABASE_PATH=/持久化磁盘的实际路径/oracle.sqlite
```

`PUBLIC_BASE_URL` 必须与浏览器实际访问来源一致，正式环境使用 HTTPS 和 Secure Cookie。静态文件与 API 建议使用同一个来源；默认不开放跨域访问，也不信任客户端伪造的转发 IP 请求头。

当前 SQLite 方案适合单个应用实例。先配置磁盘持久化和备份，再上线；多个实例共享数据时应迁移到合适的集中式数据库。

禁止提交 `.env`、`.alipay-sandbox.json`、数据库、密钥文件和 `node_modules`。后端只公开 `../dist`，不会通过静态服务暴露这些文件。
