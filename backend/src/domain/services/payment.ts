import { config } from '../../config/index.js';
import { Payment } from '../entities/payment/Payment.entity.js';
import type { PaymentRepository } from '../entities/payment/Payment.repository.js';
import type { ListingRepository } from '../entities/listing/Listing.repository.js';
import type { WalletRepository } from '../entities/wallet/Wallet.repository.js';
import { PaymentRepositoryImpl } from '../infrastructure/payment/PaymentRepository.impl.js';
import { ListingRepositoryImpl } from '../infrastructure/listing/ListingRepository.impl.js';
import { WalletRepositoryImpl } from '../infrastructure/wallet/WalletRepository.impl.js';
import { createPaymentProvider } from '../../services/payment/provider.js';
import { AppError } from '../../errors.js';
import type { AuthUser } from '../../middleware/auth.js';

// Prices are entered in Toman by the UI and stored/charged in IRR (×10).
const FEATURED_PRICES_IRR: Record<string, number> = {
  silver: 49_000 * 10,
  gold: 99_000 * 10,
  diamond: 199_000 * 10,
};
const SUBSCRIPTION_PRICES_TOMAN: Record<string, { monthly: number; yearly: number }> = {
  basic: { monthly: 200_000, yearly: 180_000 },
  professional: { monthly: 500_000, yearly: 420_000 },
  enterprise: { monthly: 1_500_000, yearly: 1_200_000 },
};
const ADDON_PRICES_TOMAN: Record<string, number> = {
  extra_listings: 80_000,
  priority_support: 120_000,
  analytics_pro: 150_000,
  featured_showcase: 200_000,
};

export class PaymentService {
  private listingRepo: ListingRepository;
  private paymentRepo: PaymentRepository;
  private walletRepo: WalletRepository;

  constructor(listingRepo?: ListingRepository, paymentRepo?: PaymentRepository, walletRepo?: WalletRepository) {
    this.listingRepo = listingRepo ?? new ListingRepositoryImpl();
    this.paymentRepo = paymentRepo ?? new PaymentRepositoryImpl();
    this.walletRepo = walletRepo ?? new WalletRepositoryImpl();
  }

  private async createPaymentRecord(data: {
    userId: string; amount: number; metadata?: Record<string, unknown>;
  }): Promise<Payment> {
    const payment = Payment.fromSnapshot({
      id: 0, userId: data.userId, amount: data.amount,
      currency: 'IRR', gateway: 'zarinpal',
      provider: config.payment.provider,
      status: 'pending', referenceId: null, providerId: null,
      description: null, metadata: data.metadata ?? null,
      paidAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await this.paymentRepo.save(payment);
    const created = await this.paymentRepo.findById(payment.id);
    return created ?? payment;
  }

  async createFeaturedPayment(listingId: number, user: AuthUser, tier = 'gold') {
    const listing = await this.listingRepo.findById(listingId);
    if (!listing) throw AppError.notFound('Listing not found');
    if (!listing.isOwnedBy(user.id)) throw AppError.forbidden('You can only feature your own listings');

    const amount = FEATURED_PRICES_IRR[tier] ?? FEATURED_PRICES_IRR.gold;
    const payment = await this.createPaymentRecord({
      userId: user.id,
      amount,
      metadata: { type: 'featured', tier, listing_id: listingId, listing_title: listing.title },
    });

    const provider = await createPaymentProvider();
    const result = await provider.createPayment(amount, 'IRR', {
      payment_id: payment.id,
      type: 'featured',
      listing_id: listingId,
    });

    if (result.success && result.providerPaymentId) {
      payment.providerId = result.providerPaymentId;
      await this.paymentRepo.save(payment);

      if (payment.provider === 'noop') {
        await this.completePayment(payment.id);
        payment.status = 'completed';
        payment.paidAt = new Date();
      }
    }

    return { ...payment.snapshot(), redirect_url: result.redirectUrl, payment_url: result.redirectUrl };
  }

  async createSubscriptionPayment(
    user: AuthUser,
    options: { plan?: string; cycle?: string; addons?: string[] } = {},
  ) {
    const plan = options.plan && SUBSCRIPTION_PRICES_TOMAN[options.plan] ? options.plan : 'professional';
    const cycle = options.cycle === 'yearly' ? 'yearly' : 'monthly';
    const baseToman = SUBSCRIPTION_PRICES_TOMAN[plan][cycle];
    const allowedAddons = new Set(['extra_listings']);
    const addonsToman = (options.addons ?? []).filter((id) => allowedAddons.has(id)).reduce(
      (sum, addon) => sum + (ADDON_PRICES_TOMAN[addon] ?? 0),
      0,
    );
    const amount = (baseToman + addonsToman) * 10;

    const payment = await this.createPaymentRecord({
      userId: user.id,
      amount,
      metadata: {
        type: 'subscription', plan, cycle,
        addons: (options.addons ?? []).filter((id) => allowedAddons.has(id)),
      },
    });

    const provider = await createPaymentProvider();
    const result = await provider.createPayment(amount, 'IRR', {
      payment_id: payment.id,
      type: 'subscription',
    });

    if (result.success && result.providerPaymentId) {
      payment.providerId = result.providerPaymentId;
      await this.paymentRepo.save(payment);

      if (payment.provider === 'noop') {
        await this.completePayment(payment.id);
        payment.status = 'completed';
        payment.paidAt = new Date();
      }
    }

    return { ...payment.snapshot(), redirect_url: result.redirectUrl, payment_url: result.redirectUrl };
  }

  async createDeposit(user: AuthUser, amountToman: number) {
    const amount = Math.round(amountToman * 10);
    const payment = await this.createPaymentRecord({
      userId: user.id,
      amount,
      metadata: { type: 'deposit' },
    });

    const provider = await createPaymentProvider();
    const result = await provider.createPayment(amount, 'IRR', {
      payment_id: payment.id,
      type: 'deposit',
    });

    if (result.success && result.providerPaymentId) {
      payment.providerId = result.providerPaymentId;
      await this.paymentRepo.save(payment);

      if (payment.provider === 'noop') {
        await this.completePayment(payment.id);
        payment.status = 'completed';
        payment.paidAt = new Date();
      }
    }

    return { ...payment.snapshot(), redirect_url: result.redirectUrl, payment_url: result.redirectUrl };
  }

  async completePayment(paymentId: number) {
    const payment = await this.paymentRepo.findById(paymentId);
    if (!payment) throw AppError.notFound('Payment not found');

    if (payment.status === 'completed') {
      return payment.snapshot();
    }

    const metadata = payment.metadata as Record<string, unknown> | null;
    const type = (metadata?.type as string) || 'featured';
    const isDeposit = type === 'deposit';

    // Deposits credit the wallet. Featured/subscription payments are settled by
    // the gateway itself and must NOT require a pre-existing wallet balance.
    if (isDeposit) {
      const transaction = await this.walletRepo.addAtomicTransaction({
        userId: payment.userId,
        type: 'deposit',
        amount: payment.amount,
        description: 'Deposit to wallet',
        referenceType: 'payment',
        referenceId: paymentId,
      });

      if (!transaction) {
        const alreadyCredited = await this.walletRepo.hasReference('payment', paymentId);
        if (!alreadyCredited) throw AppError.validation('Wallet deposit could not be recorded');
      }
    }

    payment.status = 'completed';
    payment.paidAt = new Date();
    await this.paymentRepo.save(payment);

    if (type === 'featured' && metadata?.listing_id) {
      const featured = await this.listingRepo.findById(metadata.listing_id as number);
      if (featured) {
        const tier = typeof metadata?.tier === 'string' ? metadata.tier : 'gold';
        const days = tier === 'diamond' ? 30 : tier === 'silver' ? 7 : 14;
        const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
        featured.isFeatured = true;
        featured.version += 1;
        await this.listingRepo.save(featured);
        const { getDb } = await import('../../config/database.js');
        const db = await getDb();
        await db.query(
          `UPDATE listings
              SET featured_tier = $1, featured_until = $2, updated_at = NOW()
            WHERE id = $3 AND deleted_at IS NULL`,
          [tier, until.toISOString(), metadata.listing_id],
        );
      }
    }

    if (type === 'subscription') {
      const plan = typeof metadata?.plan === 'string' ? metadata.plan : 'professional';
      const months = metadata?.cycle === 'yearly' ? 12 : 1;
      const addons = Array.isArray(metadata?.addons)
      ? (metadata.addons as string[]).filter((id) => id === 'extra_listings')
      : [];
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + months);
      const baseLimit = plan === 'enterprise' ? 999999 : plan === 'professional' ? 200 : 50;
      const listingsLimit = baseLimit + (addons.includes('extra_listings') ? 50 : 0);
      const { getDb } = await import('../../config/database.js');
      const db = await getDb();
      const { rows: userRows } = await db.query('SELECT role, name, email FROM users WHERE id = $1', [payment.userId]);
      const user = userRows[0] as { role?: string; name?: string | null; email?: string } | undefined;

      if (user?.role === 'store') {
        await db.query(
          `UPDATE store_profiles
              SET subscription_plan = $1, subscription_expires_at = $2, listings_limit = $3, updated_at = NOW()
            WHERE user_id = $4`,
          [plan, expiresAt.toISOString(), listingsLimit, payment.userId],
        );
      } else {
        const updated = await db.query(
          `UPDATE dealer_profiles
              SET subscription_plan = $1, subscription_expires_at = $2, listings_limit = $3, updated_at = NOW()
            WHERE user_id = $4`,
          [plan, expiresAt.toISOString(), listingsLimit, payment.userId],
        );
        if ((updated.rowCount ?? 0) === 0) {
          await db.query(
            `INSERT INTO dealer_profiles (user_id, business_name, dealer_code, subscription_plan, subscription_expires_at, listings_limit, status)
             VALUES ($1, $2, NULL, $3, $4, $5, 'pending')`,
            [payment.userId, user?.name || user?.email || 'کاربر', plan, expiresAt.toISOString(), listingsLimit],
          );
          await db.query("UPDATE users SET role = 'dealer', updated_at = NOW() WHERE id = $1 AND role = 'user'", [payment.userId]);
        }
      }
    }

    return payment.snapshot();
  }
}

export const paymentService = new PaymentService();
