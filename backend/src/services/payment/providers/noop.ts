import type { PaymentInterface, PaymentResult } from '../provider.js';

export class NoopPaymentProvider implements PaymentInterface {
  async createPayment(_amount: number, _currency: string, _metadata: Record<string, unknown>): Promise<PaymentResult> {
    return {
      success: true,
      providerPaymentId: `noop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    };
  }

  async verifyPayment(providerPaymentId: string): Promise<PaymentResult> {
    return { success: true, providerPaymentId };
  }

  async refund(providerPaymentId: string, _amount?: number): Promise<PaymentResult> {
    return { success: true, providerPaymentId };
  }
}
