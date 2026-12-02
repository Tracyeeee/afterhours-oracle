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

先调用 `/api/session`，浏览器保存 HttpOnly Cookie，后续同源请求自动携带。所有写请求使用 `Content-Type: application/json`，并将会话接口返回的令牌放入 `X-CSRF-Token` 请求头。服务端不信任客户端传入的用户 ID、结果、价格或时间。

抽出但尚未翻开的记录只返回 ID、玩法、周期、抽牌时间和 `revealed: false`；翻牌后才返回完整解读，历史记录不会提前揭晓。每日／每周重复抽取返回同一记录，此刻抽牌每次独立。分别保留最近 7／30／4 条记录。

## 与现有页面的关系

后端可以直接提供当前页面的静态资源，但**这一轮没有改动前端数据来源**：现有页面继续使用浏览器本地抽牌和记录。上面的 API 已可独立调用；后续接前端时再统一服务端记录、迁移方案和网络失败提示，避免两套记录混在一起。

当前使用浏览器匿名会话，有效期 30 天；它不等于注册账号。清除 Cookie、更换浏览器或会话过期后，无法通过当前机制恢复原记录。收费与跨设备权益需要后续设计正式的账号与恢复机制。

## 支付准备的边界

已安装支付宝官方 Node.js SDK，`src/alipay.js` 保留独立的 SDK 适配器。此前取得的沙箱配置只在本机 `.alipay-sandbox.json` 内，已加入 Git 忽略。

正常启动**不加载支付凭证、不注册支付／退款路由，也不需要支付账号或价格配置**。`/api/config` 始终返回 `paymentsEnabled: false`。支付集成和联调尚未完成，不代表可以正式收款。后续确定商品、价格、用户身份和部署环境后，再接订单、通知、主动查单和权益交付。

## 部署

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
