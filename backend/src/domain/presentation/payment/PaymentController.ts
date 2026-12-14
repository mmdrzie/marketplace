import type { Context } from 'hono';
import { PaymentRepository } from '../../entities/payment/Payment.repository.js';
import { paymentService } from '../../services/payment.js';

export class PaymentController {
  constructor(private readonly repo: PaymentRepository) {}

  async get(c: Context): Promise<Response> {
    const user = c.get('user') as { id: string; role?: string };
    const payment = await this.repo.findById(Number(c.req.param('id')));
    const snapshot = payment?.snapshot();
    // Ownership check: numeric IDs are guessable; never expose another user's
    // amount/metadata. Admins may inspect any payment.
    if (!snapshot || (snapshot.userId !== user.id && user.role !== 'admin')) {
      return c.json({ error: 'Not found' }, 404);
    }
    return c.json({ data: snapshot });
  }

  async listByUser(c: Context): Promise<Response> {
    const user = c.get('user');
    const payments = await this.repo.findByUser(user.id);
    return c.json({ data: payments.map(p => p.snapshot()) });
  }

  async createFeatured(c: Context): Promise<Response> {
    const user = c.get('user');
    const { listing_id, tier } = await c.req.json();
    const result = await paymentService.createFeaturedPayment(listing_id, user, typeof tier === 'string' ? tier : 'gold');
    return c.json({ success: true, data: result }, 201);
  }

  async createSubscription(c: Context): Promise<Response> {
    const user = c.get('user');
    const body = await c.req.json().catch(() => ({}));
    const result = await paymentService.createSubscriptionPayment(user, {
      plan: typeof body.plan === 'string' ? body.plan : undefined,
      cycle: typeof body.cycle === 'string' ? body.cycle : undefined,
      addons: Array.isArray(body.addons) ? body.addons.filter((a: unknown): a is string => typeof a === 'string') : undefined,
    });
    return c.json({ success: true, data: result }, 201);
  }

  async createDeposit(c: Context): Promise<Response> {
    const user = c.get('user');
    const { amount } = await c.req.json();
    const result = await paymentService.createDeposit(user, Number(amount));
    return c.json({ success: true, data: result }, 201);
  }
}
