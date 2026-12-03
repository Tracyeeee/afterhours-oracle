import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { Store } from './store.js';

try {
  const config = loadConfig();
  const { app, store } = createApp(config, new Store(config.databasePath));
  const server = app.listen(config.port, config.host, () => {
    console.log(`运势牌后端已启动：${config.baseUrl}`);
    console.log('支付功能未启用。数据保存在本地 SQLite 数据库。');
  });
  server.on('error', () => { console.error('服务启动失败，请检查端口是否占用及目录权限。'); store.close(); process.exitCode = 1; });
  const shutdown = () => {
    server.close(() => { store.close(); process.exit(0); });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch {
  console.error('后端启动失败，请检查环境配置和数据目录权限。');
  process.exitCode = 1;
}
