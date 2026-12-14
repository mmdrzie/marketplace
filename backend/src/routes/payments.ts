import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { paymentController } from '../container.js';
import { auth } from '../middleware/auth.js';
import { getDb } from '../config/database.js';
import { createPaymentProvider } from '../services/payment/provider.js';
import { paymentService } from '../domain/services/payment.js';
import { config } from '../config/index.js';

const router = new Hono();

const depositSchema = z.object({
  // Toman. The service converts to IRR; bound client-supplied amounts so a
  // single request cannot mint an unlimited wallet balance.
  amount: z.number().int().min(1_000).max(100_000_000),
});

const featuredSchema = z.object({
  listing_id: z.number().int().positive(),
});

// Zarinpal returns the user here with ?Authority=...&Status=OK|NOK.
// This route is public because the browser is redirected by the gateway.
router.get('/verify', async (c) => {
  const authority = c.req.query('Authority') || c.req.query('authority');
  const status = c.req.query('Status') || c.req.query('status');
  const successUrl = `${config.frontendUrl}/payment/success`;
  const cancelUrl = `${config.frontendUrl}/payment/cancel`;
  if (!authority) return c.redirect(cancelUrl);
  if (status && status.toUpperCase() !== 'OK') return c.redirect(cancelUrl);

  const db = await getDb();
  const { rows } = await db.query(
    'SELECT id, amount, status FROM payments WHERE provider_id = $1 ORDER BY id DESC LIMIT 1',
    [authority],
  );
  const payment = rows[0] as { id: number; amount: number; status: string } | undefined;
  if (!payment) return c.redirect(cancelUrl);
  if (payment.status === 'completed') return c.redirect(successUrl);

  try {
    const provider = await createPaymentProvider();
    const verified = await provider.verifyPayment(authority, payment.amount);
    if (!verified.success) return c.redirect(cancelUrl);
    await paymentService.completePayment(payment.id);
    return c.redirect(successUrl);
  } catch {
    return c.redirect(cancelUrl);
  }
});

router.post('/featured', auth(), zValidator('json', featuredSchema), async (c) => {
  return paymentController.createFeatured(c);
});

router.post('/dealer-subscription', auth(), async (c) => {
  return paymentController.createSubscription(c);
});

router.post('/deposit', auth(), zValidator('json', depositSchema), async (c) => {
  return paymentController.createDeposit(c);
});

export { router as paymentRouter };
