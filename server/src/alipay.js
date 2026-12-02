import { AlipaySdk } from 'alipay-sdk';

export class AlipayProvider {
  constructor(config) {
    this.config = config;
    this.sdk = new AlipaySdk(config.sdkConfig);
  }
  checkout(order) {
    const options = {
      returnUrl: `${this.config.baseUrl}/payment/return`,
      bizContent: {
        out_trade_no: order.out_trade_no,
        total_amount: (order.amount_cents / 100).toFixed(2),
        subject: this.config.mode === 'sandbox' ? `沙箱测试${order.title}` : order.title,
        product_code: 'FAST_INSTANT_TRADE_PAY',
        timeout_express: '30m',
      },
    };
    if (this.config.notifyUrl) options.notifyUrl = this.config.notifyUrl;
    return this.sdk.pageExec('alipay.trade.page.pay', 'POST', options);
  }
  verify(params) { return this.sdk.checkNotifySignV2(params); }
  exec(method, bizContent) {
    return this.sdk.exec(method, { bizContent }, { validateSign: true });
  }
  query(order) { return this.exec('alipay.trade.query', { out_trade_no: order.out_trade_no }); }
  close(order) { return this.exec('alipay.trade.close', { out_trade_no: order.out_trade_no }); }
  refund(order, refund) {
    return this.exec('alipay.trade.refund', {
      out_trade_no: order.out_trade_no,
      out_request_no: refund.id,
      refund_amount: (refund.amount_cents / 100).toFixed(2),
      refund_reason: refund.reason,
    });
  }
  queryRefund(order, refund) {
    return this.exec('alipay.trade.fastpay.refund.query', { out_trade_no: order.out_trade_no, out_request_no: refund.id });
  }
}

export function amountCents(value) {
  if (typeof value !== 'string' || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : null;
}

export function matchesOrder(order, params, config, notification = false) {
  if (params.out_trade_no !== order.out_trade_no || amountCents(params.total_amount) !== order.amount_cents) return false;
  if (typeof params.trade_no !== 'string' || !params.trade_no || (order.trade_no && order.trade_no !== params.trade_no)) return false;
  if (notification && (params.app_id !== config.sdkConfig.appId || params.seller_id !== config.sellerId)) return false;
  // API responses are verified by the SDK and scoped to our app credentials.
  if (params.app_id && params.app_id !== config.sdkConfig.appId) return false;
  if (params.seller_id && params.seller_id !== config.sellerId) return false;
  return true;
}

export const isPaid = (params) => ['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(params.trade_status)
  && !params.out_biz_no && !params.gmt_refund && !params.refund_fee;
