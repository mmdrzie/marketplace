import type { UserRepository } from '../entities/user/User.repository.js';
import type { DealerRepository } from '../entities/dealer/Dealer.repository.js';
import { UserRepositoryImpl } from '../infrastructure/user/UserRepository.impl.js';
import { DealerRepositoryImpl } from '../infrastructure/dealer/DealerRepository.impl.js';
import { AppError } from '../../errors.js';
import { permissionService } from '../../services/permission/index.js';
import { businessProfileService } from './businessProfileService.js';
import type { AuthUser } from '../../middleware/auth.js';

export class DealerService {
  private userRepo: UserRepository;
  private dealerRepo: DealerRepository;

  constructor(userRepo?: UserRepository, dealerRepo?: DealerRepository) {
    this.userRepo = userRepo ?? new UserRepositoryImpl();
    this.dealerRepo = dealerRepo ?? new DealerRepositoryImpl();
  }

  async upgrade(input: {
    role: 'dealer' | 'agency' | 'store';
    business_name: string;
    user: AuthUser;
    dealer_code?: string;
    business_address?: string;
    business_description?: string;
  }) {
    const capability = input.role === 'agency'
      ? 'account:upgrade-agency'
      : input.role === 'store'
        ? 'account:upgrade-store'
        : 'account:upgrade-dealer';

    const allowed = permissionService.can(capability, input.user);
    if (!allowed) {
      throw AppError.forbidden('You do not have permission to perform this action');
    }

    const existingUser = await this.userRepo.findById(input.user.id);
    if (!existingUser) throw AppError.notFound('User not found');

    const snapshot = existingUser.snapshot();
    const UserEntity = (await import('../entities/user/User.entity.js')).User;
    const updatedUser = UserEntity.fromSnapshot({ ...snapshot, role: input.role, updatedAt: new Date().toISOString() });
    await this.userRepo.save(updatedUser);

    // dealer/agency → dealer_profiles (status='pending', dealer_code persisted);
    // store keeps the user-row only (store_profiles is created via
    // POST /auth/business-profile or the store registration flow).
    if (input.role !== 'store') {
      const profile = await businessProfileService.upsertDealer(input.user.id, input.role, {
        business_name: input.business_name,
        dealer_code: input.dealer_code,
        business_address: input.business_address,
        description: input.business_description,
      });
      return profile.profile;
    }
    return { role: input.role, businessName: input.business_name, status: 'pending' };
  }

  async myListings(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) throw AppError.notFound('User not found');
    const { getDb } = await import('../../config/database.js');
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT l.*, c.name AS category_name, c.slug AS category_slug,
              p.name AS province_name, ci.name AS city_name
         FROM listings l
         LEFT JOIN categories c ON c.id = l.category_id
         LEFT JOIN provinces p ON p.id = l.province_id
         LEFT JOIN cities ci ON ci.id = l.city_id
        WHERE l.user_id = $1 AND l.deleted_at IS NULL
        ORDER BY l.created_at DESC
        LIMIT 200`,
      [userId],
    );
    return rows;
  }

  async stats(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) throw AppError.notFound('User not found');
    if (user.role !== 'dealer' && user.role !== 'agency' && user.role !== 'store') {
      throw AppError.forbidden('Access denied');
    }
    const { getDb } = await import('../../config/database.js');
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT
         (SELECT COUNT(*)::int FROM listings WHERE user_id = $1 AND status = 'published' AND deleted_at IS NULL) AS active_listings,
         (SELECT COALESCE(SUM(views), 0)::int FROM listings WHERE user_id = $1 AND deleted_at IS NULL) AS views,
         (SELECT COALESCE(SUM(dv.views), 0)::int
            FROM listing_views_daily dv
            JOIN listings l ON l.id = dv.listing_id
           WHERE l.user_id = $1 AND dv.date = CURRENT_DATE) AS today_views,
         (SELECT COUNT(*)::int FROM conversations c
            JOIN listings l ON l.id = c.listing_id
           WHERE l.user_id = $1 AND c.created_at >= CURRENT_DATE) AS today_contacts,
         (SELECT COUNT(*)::int FROM conversations c
            JOIN listings l ON l.id = c.listing_id
           WHERE l.user_id = $1) AS contacts,
         (SELECT COUNT(*)::int FROM messages m
            JOIN conversations c ON c.id = m.conversation_id
           WHERE c.seller_id = $1 AND m.sender_id <> $1 AND m.is_read = false) AS unread_messages,
         (SELECT COALESCE(json_agg(x), '[]'::json) FROM (
            SELECT m.body AS description, m.created_at AS created_at, m.conversation_id AS conversation_id
              FROM messages m
              JOIN conversations c ON c.id = m.conversation_id
             WHERE c.seller_id = $1
             ORDER BY m.created_at DESC
             LIMIT 5
          ) x) AS recent_activities`,
      [userId],
    );
    const row = rows[0] as Record<string, unknown>;
    return {
      active_listings: row.active_listings ?? 0,
      views: row.views ?? 0,
      today_views: row.today_views ?? 0,
      contacts: row.contacts ?? 0,
      today_contacts: row.today_contacts ?? 0,
      unread_messages: row.unread_messages ?? 0,
      recent_activities: row.recent_activities ?? [],
    };
  }

  async subscription(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) throw AppError.notFound('User not found');
    const { getDb } = await import('../../config/database.js');
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT subscription_plan, subscription_expires_at
         FROM dealer_profiles WHERE user_id = $1`,
      [userId],
    );
    const row = rows[0] as { subscription_plan?: string; subscription_expires_at?: string | null } | undefined;
    return {
      plan: row?.subscription_plan ?? 'free',
      expiresAt: row?.subscription_expires_at ?? null,
    };
  }
}

export const dealerService = new DealerService();
