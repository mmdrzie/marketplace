import type { Context } from 'hono';
import { dealerService } from '../../services/dealer.js';
import { getDb } from '../../../config/database.js';

export class DealerController {
  async upgrade(c: Context): Promise<Response> {
    const user = c.get('user');
    const { role, business_name, dealer_code, business_address, business_description } = await c.req.json();
    const profile = await dealerService.upgrade({ role, business_name, user, dealer_code, business_address, business_description });
    return c.json({ success: true, data: profile }, 201);
  }

  async myListings(c: Context): Promise<Response> {
    const user = c.get('user');
    const listings = await dealerService.myListings(user.id);
    return c.json({ success: true, data: listings });
  }

  async stats(c: Context): Promise<Response> {
    const user = c.get('user');
    const data = await dealerService.stats(user.id);
    return c.json({ success: true, data });
  }

  async subscription(c: Context): Promise<Response> {
    const user = c.get('user');
    const data = await dealerService.subscription(user.id);
    return c.json({ success: true, data });
  }

  async getPublicProfile(c: Context): Promise<Response> {
    const userId = c.req.param('id');
    if (!userId) return c.json({ error: 'Not found' }, 404);
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar, u.role, u.city, u.created_at,
              dp.business_name, dp.logo, dp.address, dp.description, dp.dealer_code,
              dp.subscription_plan, dp.subscription_expires_at, dp.listings_limit, dp.is_verified, dp.status,
              (SELECT COUNT(*)::int FROM listings l WHERE l.user_id = u.id AND l.status = 'published' AND l.deleted_at IS NULL) AS listings_count,
              (SELECT COALESCE(AVG(r.rating), 0)::float FROM dealer_reviews r WHERE r.dealer_id = u.id) AS avg_rating,
              (SELECT COUNT(*)::int FROM dealer_reviews r WHERE r.dealer_id = u.id) AS total_reviews
         FROM users u
         LEFT JOIN dealer_profiles dp ON dp.user_id = u.id
        WHERE u.id = $1 AND u.deleted_at IS NULL AND u.role IN ('dealer', 'agency')`,
      [userId],
    );
    const row = rows[0] as Record<string, unknown> | undefined;
    if (!row) return c.json({ success: false, error: { message: 'Dealer not found' } }, 404);

    return c.json({
      success: true,
      data: {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        avatar: row.avatar,
        role: row.role,
        city: row.city,
        created_at: row.created_at,
        listings_count: row.listings_count ?? 0,
        avg_rating: row.avg_rating ?? 0,
        total_reviews: row.total_reviews ?? 0,
        dealer_profile: {
          business_name: row.business_name,
          logo: row.logo,
          address: row.address,
          description: row.description,
          dealer_code: row.dealer_code,
          subscription_plan: row.subscription_plan ?? 'free',
          subscription_expires_at: row.subscription_expires_at ?? null,
          listings_limit: row.listings_limit ?? 0,
          is_verified: row.is_verified ?? false,
          status: row.status ?? 'pending',
        },
      },
    });
  }

  async listReviews(c: Context): Promise<Response> {
    const dealerId = c.req.param('id');
    if (!dealerId) return c.json({ error: 'Not found' }, 404);
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT r.id, r.rating, r.comment, r.created_at,
              u.name AS author, u.avatar
         FROM dealer_reviews r
         JOIN users u ON u.id = r.user_id
        WHERE r.dealer_id = $1
        ORDER BY r.created_at DESC
        LIMIT 100`,
      [dealerId],
    );
    return c.json({
      success: true,
      data: (rows as Record<string, unknown>[]).map((r) => ({
        id: r.id,
        rating: r.rating,
        text: r.comment,
        created_at: r.created_at,
        author: r.author,
        avatar: r.avatar,
      })),
    });
  }

  async addReview(c: Context): Promise<Response> {
    const user = c.get('user');
    const dealerId = c.req.param('id');
    const body = await c.req.json().catch(() => ({}));
    const rating = Number(body.rating);
    const comment = typeof body.comment === 'string' ? body.comment : typeof body.text === 'string' ? body.text : '';
    if (!dealerId || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return c.json({ success: false, error: { message: 'Rating must be between 1 and 5' } }, 422);
    }
    if (dealerId === user.id) {
      return c.json({ success: false, error: { message: 'You cannot review yourself' } }, 422);
    }
    const db = await getDb();
    const { rows } = await db.query(
      `INSERT INTO dealer_reviews (dealer_id, user_id, rating, comment)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (dealer_id, user_id)
       DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment
       RETURNING id, rating, comment, created_at`,
      [dealerId, user.id, rating, comment.slice(0, 2000)],
    );
    return c.json({ success: true, data: rows[0] }, 201);
  }
}
