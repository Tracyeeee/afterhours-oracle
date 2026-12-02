import { readFileSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const projectRoot = fileURLToPath(new URL('../', import.meta.url));
export const sandboxPath = path.join(projectRoot, '.alipay-sandbox.json');
export const sandboxGateway = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';

function required(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`支付配置缺少 ${name}`);
  return value;
}

export function loadPaymentConfig(env = process.env) {
  const mode = env.PAYMENT_MODE || 'sandbox';
  if (!['sandbox', 'production'].includes(mode)) throw new Error('PAYMENT_MODE 必须为 sandbox 或 production');
  const port = Number(env.PORT || 4200);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 无效');
  const base = new URL(env.PUBLIC_BASE_URL || `http://127.0.0.1:${port}`);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('PUBLIC_BASE_URL 必须是本服务的完整来源地址，不含路径、查询或凭据');
  }
  let sdkConfig, sellerId;
  if (mode === 'sandbox') {
    if (!lstatSync(sandboxPath).isFile() || lstatSync(sandboxPath).isSymbolicLink()) throw new Error('沙箱配置必须为普通本地文件');
    const data = JSON.parse(readFileSync(sandboxPath, 'utf8'));
    const app = data.appIds?.[0];
    sdkConfig = {
      appId: required(app?.appId, 'appId'),
      privateKey: required(app?.appPrivatePkcsKey, 'appPrivatePkcsKey'),
      alipayPublicKey: required(app?.alipayPublicKey, 'alipayPublicKey'),
      gateway: sandboxGateway,
      keyType: 'PKCS1', signType: 'RSA2', camelcase: false, timeout: 8000,
    };
    sellerId = required(data.sandboxAccounts?.partner?.userId, 'sandboxAccounts.partner.userId');
  } else {
    if (base.protocol !== 'https:') throw new Error('正式环境需要 HTTPS 的 PUBLIC_BASE_URL');
    sdkConfig = {
      appId: required(env.ALIPAY_APP_ID, 'ALIPAY_APP_ID'),
      privateKey: required(env.ALIPAY_PRIVATE_KEY, 'ALIPAY_PRIVATE_KEY'),
      alipayPublicKey: required(env.ALIPAY_PUBLIC_KEY, 'ALIPAY_PUBLIC_KEY'),
      gateway: 'https://openapi.alipay.com/gateway.do',
      keyType: 'PKCS1', signType: 'RSA2', camelcase: false, timeout: 8000,
    };
    sellerId = required(env.ALIPAY_SELLER_ID, 'ALIPAY_SELLER_ID');
  }
  const notifyUrl = env.ALIPAY_NOTIFY_URL || '';
  if (notifyUrl && new URL(notifyUrl).href !== `${base.origin}/api/alipay/notify`) {
    throw new Error('ALIPAY_NOTIFY_URL 必须对应本服务实际的 /api/alipay/notify 路由');
  }
  return {
    mode, port, host: env.HOST || '127.0.0.1', baseUrl: base.origin,
    sdkConfig, sellerId, notifyUrl, secureCookie: base.protocol === 'https:',
    enabled: false,
    databasePath: path.resolve(projectRoot, env.DATABASE_PATH || `data/${mode}.sqlite`),
    adminToken: env.ADMIN_API_TOKEN || '',
    catalog: [],
  };
}

// The normal app does not load payment credentials or depend on a payment account.
// Payment routes and pricing will be designed in a later change.
export function loadConfig(env = process.env) {
  const port = Number(env.PORT || 4200);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 无效');
  const base = new URL(env.PUBLIC_BASE_URL || `http://127.0.0.1:${port}`);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('PUBLIC_BASE_URL 必须是完整的来源地址，不含路径、查询或凭据');
  }
  if (env.NODE_ENV === 'production' && (!env.PUBLIC_BASE_URL || base.protocol !== 'https:')) {
    throw new Error('正式部署请配置 HTTPS 的 PUBLIC_BASE_URL');
  }
  return {
    port, host: env.HOST || '127.0.0.1', baseUrl: base.origin,
    secureCookie: base.protocol === 'https:',
    databasePath: path.resolve(projectRoot, env.DATABASE_PATH || 'data/oracle.sqlite'),
    frontendPath: fileURLToPath(new URL('../../dist/', import.meta.url)),
    paymentsEnabled: false,
  };
}
