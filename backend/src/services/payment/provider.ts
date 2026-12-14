export interface PaymentResult {
  success: boolean;
  providerPaymentId?: string;
  redirectUrl?: string;
  error?: string;
}

export interface PaymentInterface {
  createPayment(amount: number, currency: string, metadata: Record<string, unknown>): Promise<PaymentResult>;
  verifyPayment(providerPaymentId: string, amount?: number): Promise<PaymentResult>;
  refund(providerPaymentId: string, amount?: number): Promise<PaymentResult>;
}

import { NoopPaymentProvider } from './providers/noop.js';

export async function createPaymentProvider(): Promise<PaymentInterface> {
  const providerName = process.env.PAYMENT_PROVIDER || 'noop';

  if (providerName === 'zarinpal') {
    const { ZarinpalProvider } = await import('./providers/zarinpal.js');
    return new ZarinpalProvider();
  }

  if (providerName !== 'noop') {
    throw new Error(`Unsupported PAYMENT_PROVIDER: ${providerName}`);
  }

  // Noop is a development/test provider only. Production is rejected by
  // assertProductionConfig at startup; this second guard prevents a typo from
  // silently falling back to a free-payment provider.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PAYMENT_PROVIDER=noop is not allowed in production');
  }

  return new NoopPaymentProvider();
}
