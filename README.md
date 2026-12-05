# 运势牌

完整网页：[打开运势牌](https://afterhours-oracle.pages.dev/)

每天固定一张今日牌，或带着此刻的心情随时抽牌。104 组内容采用「牌面一句话、具体解读、一个反思问题」，支持翻牌、放大详情、保存长图和回看记录。

## 运行与发布

- 完整前端：`dist/`。
- 本地 Node.js + Express + SQLite 后端：[启动说明](server/README.md)。
- 公网 Cloudflare Pages + D1：[部署说明](cloudflare/README.md)。Pages 运行同一套完整 API，复用原 D1。
- 根目录静态页面是早期 GitHub Pages 演示，当前完整版本请使用上面的 Pages 主入口。

记录依赖当前浏览器的 30 天匿名会话，不支持跨设备账号恢复。更换域名不会自动转移 Cookie 或浏览器存档；新入口首次打开会建立新会话，原有数据库记录仍保留。付费功能尚未启用。
