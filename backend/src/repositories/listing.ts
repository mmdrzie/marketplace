import { getDb } from '../config/database.js';
import { ListingRepositoryImpl } from '../domain/infrastructure/listing/ListingRepository.impl.js';
import type { ListingSnapshot } from '../domain/entities/listing/Listing.entity.js';

export type ListingStatus = 'draft' | 'pending' | 'published' | 'rejected' | 'sold' | 'archived';
export type PriceType = 'fixed' | 'negotiable' | 'auction';

export interface ListingRow {
  id: number;
  user_id: string;
  category_id: number;
  province_id: number | null;
  city_id: number | null;
  title: string;
  slug: string;
  description: string;
  price: number;
  price_type: PriceType;
  status: ListingStatus;
  is_featured: boolean;
  views: number;
  primary_image: string | null;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  year?: number | null;
  mileage?: number | null;
  photo_count?: number;
  seller_verified?: boolean | null;
  is_dealer?: boolean;
  gearbox?: string | null;
  fuel_type?: string | null;
  color?: string | null;
  body_condition?: string | null;
}

/**
 * Card-facing fields that are too expensive to fetch per listing on the
 * client: photo count, seller trust and the handful of attributes shown on
 * search cards (gearbox, fuel, colour, body condition).
 */
const LISTING_CARD_FIELDS = `
  (SELECT COUNT(*)::int FROM listing_images li WHERE li.listing_id = l.id) AS photo_count,
  dp.is_verified AS seller_verified,
  (dp.user_id IS NOT NULL) AS is_dealer,
  la_attrs.gearbox, la_attrs.fuel_type, la_attrs.color, la_attrs.body_condition
`;

const LISTING_CARD_JOINS = `
  LEFT JOIN dealer_profiles dp ON dp.user_id = l.user_id
  LEFT JOIN LATERAL (
    SELECT
      MAX(la.value) FILTER (WHERE a.name = 'gearbox') AS gearbox,
      MAX(la.value) FILTER (WHERE a.name = 'fuel_type') AS fuel_type,
      MAX(la.value) FILTER (WHERE a.name = 'color') AS color,
      MAX(la.value) FILTER (WHERE a.name = 'body_condition') AS body_condition
    FROM listing_attributes la
    JOIN attributes a ON a.id = la.attribute_id
    WHERE la.listing_id = l.id
  ) la_attrs ON true
`;

export type CreateListingData = {
  user_id: string;
  category_id: number;
  vehicle_model_id: number;
  vehicle_variant_id?: number | null;
  year?: number | null;
  mileage?: number | null;
  title: string;
  slug: string;
  description?: string;
  price?: number | null;
  price_type?: PriceType;
  province_id?: number | null;
  city_id?: number | null;
  status?: ListingStatus;
};

export interface UpdateListingData {
  title?: string;
  description?: string;
  price?: number | null;
  price_type?: PriceType;
  category_id?: number;
  vehicle_model_id?: number;
  vehicle_variant_id?: number | null;
  year?: number | null;
  mileage?: number | null;
  province_id?: number | null;
  city_id?: number | null;
  status?: ListingStatus;
  is_featured?: boolean;
  views?: number;
  primary_image?: string | null;
  published_at?: string | null;
  expires_at?: string | null;
  slug?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  telegram?: string;
}

export interface ListingFilters {
  scope?: 'me';
  userId?: string;
  seller_id?: string;
  category?: string;
  province?: string;
  q?: string;
  city_id?: string;
  status?: string;
  min_price?: number;
  max_price?: number;
  brand?: string;
  model?: string;
  year_from?: string;
  year_to?: string;
  seller_type?: string;
  mileage_from?: string;
  mileage_to?: string;
  mileage_zero?: string;
  gearbox?: string;
  has_photo?: string;
  has_price?: string;
  color?: string;
  fuel_type?: string;
  special_case?: string;
  body_condition?: string;
  cylinders?: string;
  drivetrain?: string;
  sort?: 'price_asc' | 'price_desc' | 'newest' | 'oldest' | 'views' | 'title';
  page?: number;
  perPage?: number;
}

function listingSnapshotToRow(s: ListingSnapshot): ListingRow {
  return {
    id: s.id,
    user_id: s.userId,
    category_id: s.categoryId,
    province_id: s.provinceId,
    city_id: s.cityId,
    title: s.title,
    slug: s.slug,
    description: s.description,
    price: s.price,
    price_type: s.priceType as PriceType,
    status: s.status as ListingStatus,
    is_featured: s.isFeatured,
    views: s.views,
    primary_image: s.primaryImage,
    published_at: s.publishedAt,
    expires_at: s.expiresAt,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
    deleted_at: s.deletedAt,
  };
}

const ALLOWED_LISTING_FIELDS = new Set([
  'title', 'description', 'price', 'price_type', 'category_id', 'province_id',
  'city_id', 'status', 'is_featured', 'views', 'primary_image', 'published_at',
  'expires_at', 'user_id', 'slug', 'email', 'phone', 'whatsapp', 'telegram',
  'vehicle_model_id', 'vehicle_variant_id', 'year', 'mileage',
]);

export class ListingRepository {
  private _domainImpl: ListingRepositoryImpl;

  constructor(domainImpl?: ListingRepositoryImpl) {
    this._domainImpl = domainImpl ?? new ListingRepositoryImpl();
  }

  async findAll(filters: ListingFilters): Promise<{ data: ListingRow[]; total: number; page: number; lastPage: number }> {
    const wheres: string[] = ['l.deleted_at IS NULL'];
    const params: unknown[] = [];
    let p = 1;

    if (filters.scope === 'me' && filters.userId) {
      wheres.push(`l.user_id = $${p++}`);
      params.push(filters.userId);
    } else if (!filters.status) {
      wheres.push(`l.status = $${p++}`);
      params.push('published');
    }

    if (filters.category) {
      wheres.push(`l.category_id IN (SELECT id FROM categories WHERE slug = ANY(string_to_array($${p++}, ',')))`);
      params.push(filters.category);
    }
    if (filters.q) {
      wheres.push(`(l.title ILIKE $${p} OR l.description ILIKE $${p})`);
      params.push(`%${filters.q}%`);
      p++;
    }
    if (filters.province) {
      wheres.push(`l.province_id = (SELECT id FROM provinces WHERE slug = $${p++} OR id::text = $${p++})`);
      params.push(filters.province);
      params.push(filters.province);
    }
    if (filters.status) {
      wheres.push(`l.status = $${p++}`);
      params.push(filters.status);
    }
    if (filters.seller_id) {
      wheres.push(`l.user_id = $${p++}`);
      params.push(filters.seller_id);
    }
    if (filters.min_price !== undefined) {
      wheres.push(`l.price >= $${p++}`);
      params.push(filters.min_price);
    }
    if (filters.max_price !== undefined) {
      wheres.push(`l.price <= $${p++}`);
      params.push(filters.max_price);
    }
    if (filters.city_id) {
      wheres.push(`l.city_id = $${p++}`);
      params.push(parseInt(filters.city_id, 10));
    }
    if (filters.brand) {
      // The public filter UI still uses display names from the static taxonomy;
      // newer clients may send a slug. Accept both.
      wheres.push(`EXISTS (
        SELECT 1 FROM vehicle_models vm_b
        JOIN brands b_b ON b_b.id = vm_b.brand_id
        WHERE vm_b.id = l.vehicle_model_id
          AND (b_b.slug = $${p} OR b_b.name ILIKE $${p + 1})
      )`);
      params.push(filters.brand, filters.brand);
      p += 2;
    }
    if (filters.model) {
      wheres.push(`EXISTS (SELECT 1 FROM vehicle_models vm_m WHERE vm_m.id = l.vehicle_model_id AND vm_m.name ILIKE $${p++})`);
      params.push(`%${filters.model}%`);
    }
    if (filters.year_from) {
      wheres.push(`l.year >= $${p++}`);
      params.push(parseInt(filters.year_from, 10));
    }
    if (filters.year_to) {
      wheres.push(`l.year <= $${p++}`);
      params.push(parseInt(filters.year_to, 10));
    }
    if (filters.seller_type) {
      if (filters.seller_type === 'personal') {
        wheres.push(`NOT EXISTS (SELECT 1 FROM dealer_profiles dp WHERE dp.user_id = l.user_id)`);
      } else if (filters.seller_type === 'dealership') {
        wheres.push(`EXISTS (SELECT 1 FROM dealer_profiles dp WHERE dp.user_id = l.user_id)`);
      }
    }
    if (filters.mileage_zero === '1') {
      wheres.push(`l.mileage = 0`);
    }
    if (filters.mileage_from) {
      wheres.push(`l.mileage >= $${p++}`);
      params.push(parseInt(filters.mileage_from, 10));
    }
    if (filters.mileage_to) {
      wheres.push(`l.mileage <= $${p++}`);
      params.push(parseInt(filters.mileage_to, 10));
    }
    if (filters.gearbox) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_g JOIN attributes a_g ON a_g.id = la_g.attribute_id WHERE la_g.listing_id = l.id AND a_g.name = 'gearbox' AND la_g.value = $${p++})`);
      params.push(filters.gearbox);
    }
    if (filters.has_photo === '1') {
      wheres.push(`EXISTS (SELECT 1 FROM listing_images li WHERE li.listing_id = l.id)`);
    }
    if (filters.has_price === '1') {
      wheres.push(`l.price > 0`);
    }
    if (filters.color) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_c JOIN attributes a_c ON a_c.id = la_c.attribute_id WHERE la_c.listing_id = l.id AND a_c.name = 'color' AND la_c.value = ANY(string_to_array($${p++}, ',')))`);
      params.push(filters.color);
    }
    if (filters.fuel_type) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_ft JOIN attributes a_ft ON a_ft.id = la_ft.attribute_id WHERE la_ft.listing_id = l.id AND a_ft.name = 'fuel_type' AND la_ft.value = $${p++})`);
      params.push(filters.fuel_type);
    }
    if (filters.special_case) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_sc JOIN attributes a_sc ON a_sc.id = la_sc.attribute_id WHERE la_sc.listing_id = l.id AND a_sc.name = 'special_case' AND la_sc.value = $${p++})`);
      params.push(filters.special_case);
    }
    if (filters.body_condition) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_bc JOIN attributes a_bc ON a_bc.id = la_bc.attribute_id WHERE la_bc.listing_id = l.id AND a_bc.name = 'body_condition' AND la_bc.value = $${p++})`);
      params.push(filters.body_condition);
    }
    if (filters.cylinders) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_cyl JOIN attributes a_cyl ON a_cyl.id = la_cyl.attribute_id WHERE la_cyl.listing_id = l.id AND a_cyl.name = 'cylinders' AND la_cyl.value = $${p++})`);
      params.push(filters.cylinders);
    }
    if (filters.drivetrain) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_dt JOIN attributes a_dt ON a_dt.id = la_dt.attribute_id WHERE la_dt.listing_id = l.id AND a_dt.name = 'drivetrain' AND la_dt.value = $${p++})`);
      params.push(filters.drivetrain);
    }

    const where = wheres.join(' AND ');
    const featuredFirst = '(l.is_featured AND (l.featured_until IS NULL OR l.featured_until > NOW())) DESC';
    let orderBy = `ORDER BY ${featuredFirst}, l.created_at DESC`;
    if (filters.sort === 'price_asc') orderBy = `ORDER BY ${featuredFirst}, l.price ASC`;
    else if (filters.sort === 'price_desc') orderBy = `ORDER BY ${featuredFirst}, l.price DESC`;
    else if (filters.sort === 'oldest') orderBy = `ORDER BY ${featuredFirst}, l.created_at ASC`;
    else if (filters.sort === 'views') orderBy = `ORDER BY ${featuredFirst}, l.views DESC`;
    else if (filters.sort === 'title') orderBy = `ORDER BY ${featuredFirst}, l.title ASC`;

    const page = filters.page || 1;
    const perPage = filters.perPage || 24;
    const offset = (page - 1) * perPage;

    const db = await getDb();
    const countRes = await db.query(`SELECT COUNT(*) as total FROM listings l WHERE ${where}`, params);
    const total = parseInt((countRes.rows[0] as { total: string }).total, 10);

    const { rows } = await db.query(
      `SELECT l.*, c.name as category_name, c.slug as category_slug, p.name as province_name,
              u.id as seller_id, u.name as seller_name, ci.name as city_name,
              ${LISTING_CARD_FIELDS}
       FROM listings l
       LEFT JOIN categories c ON c.id = l.category_id
       LEFT JOIN provinces p ON p.id = l.province_id
       LEFT JOIN users u ON u.id = l.user_id
       LEFT JOIN cities ci ON ci.id = l.city_id
       ${LISTING_CARD_JOINS}
       WHERE ${where} ${orderBy} LIMIT $${p++} OFFSET $${p++}`,
      [...params, perPage, offset],
    );

    return { data: rows as ListingRow[], total, page, lastPage: Math.ceil(total / perPage) };
  }

  async findBySlug(slug: string) {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT l.*,
              c.name as category_name, c.slug as category_slug,
              p.name as province_name,
              u.id as seller_id, u.name as seller_name, u.avatar as seller_avatar,
              ci.name as city_name
       FROM listings l
       LEFT JOIN categories c ON c.id = l.category_id
       LEFT JOIN provinces p ON p.id = l.province_id
       LEFT JOIN users u ON u.id = l.user_id
       LEFT JOIN cities ci ON ci.id = l.city_id
       WHERE l.slug = $1 AND l.deleted_at IS NULL`,
      [slug],
    );
    return rows[0] as ListingRow & { category_name?: string; category_slug?: string; province_name?: string; seller_name?: string; seller_avatar?: string } | undefined;
  }

  async findById(id: number) {
    const listing = await this._domainImpl.findById(id);
    if (!listing) return undefined;
    return listingSnapshotToRow(listing.snapshot());
  }

  async findAttributes(listingId: number) {
    const db = await getDb();
    const { rows } = await db.query(
      `SELECT la.*, a.name, a.label, a.type, a.unit
       FROM listing_attributes la
       JOIN attributes a ON a.id = la.attribute_id
       WHERE la.listing_id = $1
       ORDER BY a.sort_order`,
      [listingId],
    );
    return rows as { id: number; listing_id: number; attribute_id: number; value: string; name: string; label: string; type: string; unit: string | null }[];
  }

  async findImages(listingId: number) {
    const db = await getDb();
    const { rows } = await db.query(
      'SELECT * FROM listing_images WHERE listing_id = $1 ORDER BY sort_order, id',
      [listingId],
    );
    return rows as { id: number; listing_id: number; url: string; thumbnail_url: string | null; medium_url: string | null; is_primary: boolean; sort_order: number; created_at: string }[];
  }

  async replaceImages(
    listingId: number,
    images: { url: string; thumbnail_url?: string; medium_url?: string; is_primary?: boolean; sort_order?: number }[],
  ) {
    const db = await getDb();
    try {
      await db.query('BEGIN');
      await db.query('DELETE FROM listing_images WHERE listing_id = $1', [listingId]);
      if (images.length) {
        const vals: string[] = [];
        const params: unknown[] = [];
        let p = 1;
        for (const img of images) {
          vals.push(`($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`);
          params.push(listingId, img.url, img.thumbnail_url ?? null, img.medium_url ?? null, img.is_primary ?? false, img.sort_order ?? 0);
        }
        await db.query(
          `INSERT INTO listing_images (listing_id, url, thumbnail_url, medium_url, is_primary, sort_order) VALUES ${vals.join(', ')}`,
          params,
        );
      }
      const primary = images.find((img) => img.is_primary)?.url ?? images[0]?.url ?? null;
      await db.query('UPDATE listings SET primary_image = $1 WHERE id = $2', [primary, listingId]);
      await db.query('COMMIT');
    } catch (err) {
      await db.query('ROLLBACK');
      throw err;
    }
  }

  async create(data: CreateListingData) {
    const db = await getDb();
    const { rows } = await db.query(
      `INSERT INTO listings (user_id, category_id, vehicle_model_id, vehicle_variant_id, year, mileage, province_id, city_id, title, slug, description, price, price_type, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [data.user_id, data.category_id, data.vehicle_model_id, data.vehicle_variant_id ?? null, data.year ?? null, data.mileage ?? null, data.province_id ?? null, data.city_id ?? null, data.title, data.slug, data.description ?? '', data.price ?? 0, data.price_type ?? 'fixed', data.status ?? 'draft'],
    );
    return rows[0] as ListingRow;
  }

  async createWithRelations(
    data: CreateListingData,
    attributes?: { attributeId: number; value: string }[],
    images?: { url: string; thumbnail_url?: string; medium_url?: string; is_primary?: boolean; sort_order?: number }[],
  ) {
    const db = await getDb();
    try {
      await db.query('BEGIN');

      if (data.vehicle_variant_id) {
        const { rows: vRows } = await db.query(
          'SELECT model_id FROM vehicle_variants WHERE id = $1',
          [data.vehicle_variant_id],
        );
        if (!vRows[0]) throw new Error('Vehicle variant not found');
        if ((vRows[0] as { model_id: number }).model_id !== data.vehicle_model_id) {
          throw new Error('Vehicle variant does not belong to the specified model');
        }
      }

      const { rows } = await db.query(
        `INSERT INTO listings (user_id, category_id, vehicle_model_id, vehicle_variant_id, year, mileage, province_id, city_id, title, slug, description, price, price_type, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING *`,
        [data.user_id, data.category_id, data.vehicle_model_id, data.vehicle_variant_id ?? null, data.year ?? null, data.mileage ?? null, data.province_id ?? null, data.city_id ?? null, data.title, data.slug, data.description ?? '', data.price ?? 0, data.price_type ?? 'fixed', data.status ?? 'draft'],
      );
      const listing = rows[0] as ListingRow;

      if (attributes?.length) {
        const vals: string[] = [];
        const params: unknown[] = [listing.id];
        let p = 2;
        for (const a of attributes) {
          vals.push(`($${p++}, $${p++}, $${p++})`);
          params.push(listing.id, a.attributeId, a.value);
        }
        await db.query(
          `INSERT INTO listing_attributes (listing_id, attribute_id, value) VALUES ${vals.join(', ')}`,
          params,
        );
      }

      if (images?.length) {
        const vals: string[] = [];
        const params: unknown[] = [];
        let p = 1;
        for (const img of images) {
          vals.push(`($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`);
          params.push(listing.id, img.url, img.thumbnail_url ?? null, img.medium_url ?? null, img.is_primary ?? false, img.sort_order ?? 0);
        }
        await db.query(
          `INSERT INTO listing_images (listing_id, url, thumbnail_url, medium_url, is_primary, sort_order) VALUES ${vals.join(', ')}`,
          params,
        );

        // The list/search projections read listings.primary_image; without this
        // a newly created listing never shows its cover on cards.
        const primary = images.find((img) => img.is_primary)?.url ?? images[0]?.url;
        if (primary) {
          await db.query('UPDATE listings SET primary_image = $1 WHERE id = $2', [primary, listing.id]);
          listing.primary_image = primary;
        }
      }

      await db.query('COMMIT');
      return listing;
    } catch (err) {
      await db.query('ROLLBACK');
      throw err;
    }
  }

  async updateWithRelations(
    id: number,
    data: UpdateListingData,
    attributes?: { attributeId: number; value: string }[],
  ) {
    const db = await getDb();
    try {
      await db.query('BEGIN');

      if (data.vehicle_variant_id !== undefined && data.vehicle_variant_id !== null && data.vehicle_model_id) {
        const { rows: vRows } = await db.query(
          'SELECT model_id FROM vehicle_variants WHERE id = $1',
          [data.vehicle_variant_id],
        );
        if (!vRows[0]) throw new Error('Vehicle variant not found');
        if ((vRows[0] as { model_id: number }).model_id !== data.vehicle_model_id) {
          throw new Error('Vehicle variant does not belong to the specified model');
        }
      }

      const fields: string[] = [];
      const values: unknown[] = [];
      let idx = 1;
      for (const [key, value] of Object.entries(data)) {
        if (value === undefined) continue;
        if (!ALLOWED_LISTING_FIELDS.has(key)) continue;
        fields.push(`${key} = $${idx++}`);
        values.push(value);
      }
      if (fields.length > 0) {
        fields.push('updated_at = NOW()');
        values.push(id);
        const { rows } = await db.query(
          `UPDATE listings SET ${fields.join(', ')} WHERE id = $${idx} AND deleted_at IS NULL RETURNING *`,
          values,
        );
        if (!rows[0]) {
          await db.query('ROLLBACK');
          return undefined;
        }
      }

      if (attributes !== undefined) {
        await db.query('DELETE FROM listing_attributes WHERE listing_id = $1', [id]);
        if (attributes.length > 0) {
          const vals: string[] = [];
          const params: unknown[] = [id];
          let p = 2;
          for (const a of attributes) {
            vals.push(`($${p++}, $${p++}, $${p++})`);
            params.push(id, a.attributeId, a.value);
          }
          await db.query(
            `INSERT INTO listing_attributes (listing_id, attribute_id, value) VALUES ${vals.join(', ')}`,
            params,
          );
        }
      }

      await db.query('COMMIT');
      return this.findById(id);
    } catch (err) {
      await db.query('ROLLBACK');
      throw err;
    }
  }

  async update(id: number, data: UpdateListingData) {
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (!ALLOWED_LISTING_FIELDS.has(key)) continue;
      fields.push(`${key} = $${idx++}`);
      values.push(value);
    }
    if (fields.length === 0) return this.findById(id);

    fields.push('updated_at = NOW()');
    values.push(id);

    const db = await getDb();
    const { rows } = await db.query(
      `UPDATE listings SET ${fields.join(', ')} WHERE id = $${idx} AND deleted_at IS NULL RETURNING *`,
      values,
    );
    return rows[0] as ListingRow | undefined;
  }

  async updateStatus(id: number, status: ListingStatus, extraFields?: Record<string, unknown>) {
    const fields: string[] = ['status = $1', 'updated_at = NOW()'];
    const values: unknown[] = [status];

    if (extraFields) {
      let idx = 2;
      for (const [key, value] of Object.entries(extraFields)) {
        fields.push(`${key} = $${idx++}`);
        values.push(value);
      }
    }

    values.push(id);
    const db = await getDb();
    const { rows } = await db.query(
      `UPDATE listings SET ${fields.join(', ')} WHERE id = $${values.length} AND deleted_at IS NULL RETURNING *`,
      values,
    );
    return rows[0] as ListingRow | undefined;
  }

  async softDelete(id: number) {
    await this._domainImpl.delete(id);
  }

  async incrementViews(id: number) {
    const db = await getDb();
    await db.query('UPDATE listings SET views = views + 1 WHERE id = $1', [id]);
  }

  async setAttributes(listingId: number, attributes: { attributeId: number; value: string }[]) {
    const db = await getDb();
    await db.query('DELETE FROM listing_attributes WHERE listing_id = $1', [listingId]);
    if (attributes.length === 0) return;

    const values: string[] = [];
    const params: unknown[] = [listingId];
    let p = 2;
    for (const attr of attributes) {
      values.push(`($${p++}, $${p++}, $${p++})`);
      params.push(listingId, attr.attributeId, attr.value);
    }
    await db.query(
      `INSERT INTO listing_attributes (listing_id, attribute_id, value) VALUES ${values.join(', ')}`,
      params,
    );
  }

  async addImages(listingId: number, images: { url: string; thumbnail_url?: string; medium_url?: string; is_primary?: boolean; sort_order?: number }[]) {
    const db = await getDb();
    const values: string[] = [];
    const params: unknown[] = [];
    let p = 1;
    for (const img of images) {
      values.push(`($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`);
      params.push(
        listingId,
        img.url,
        img.thumbnail_url ?? null,
        img.medium_url ?? null,
        img.is_primary ?? false,
        img.sort_order ?? 0,
      );
    }
    const { rows } = await db.query(
      `INSERT INTO listing_images (listing_id, url, thumbnail_url, medium_url, is_primary, sort_order)
       VALUES ${values.join(', ')} RETURNING *`,
      params,
    );
    return rows[0];
  }

  async addImage(listingId: number, data: { url: string; thumbnail_url?: string; medium_url?: string; is_primary?: boolean; sort_order?: number }) {
    const db = await getDb();
    const { rows } = await db.query(
      `INSERT INTO listing_images (listing_id, url, thumbnail_url, medium_url, is_primary, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [listingId, data.url, data.thumbnail_url ?? null, data.medium_url ?? null, data.is_primary ?? false, data.sort_order ?? 0],
    );
    return rows[0];
  }

  async removeImage(id: number) {
    const db = await getDb();
    await db.query('DELETE FROM listing_images WHERE id = $1', [id]);
  }

  async search(q: string, filters: Omit<ListingFilters, 'scope'>): Promise<{ data: ListingRow[]; total: number; page: number; lastPage: number }> {
    const safeQ = (q || '').slice(0, 200);
    const term = `%${safeQ}%`;
    const wheres: string[] = ['l.deleted_at IS NULL', 'l.status = $1', '(l.title ILIKE $2 OR l.description ILIKE $3)'];
    const params: unknown[] = ['published', term, term];
    let p = 4;

    if (filters.seller_id) {
      wheres.push(`l.user_id = $${p++}`);
      params.push(filters.seller_id);
    }
    if (filters.category) {
      wheres.push(`l.category_id IN (SELECT id FROM categories WHERE slug = ANY(string_to_array($${p++}, ',')))`);
      params.push(filters.category);
    }
    if (filters.q) {
      wheres.push(`(l.title ILIKE $${p} OR l.description ILIKE $${p})`);
      params.push(`%${filters.q}%`);
      p++;
    }
    if (filters.province) {
      wheres.push(`l.province_id = (SELECT id FROM provinces WHERE slug = $${p++} OR id::text = $${p++})`);
      params.push(filters.province);
      params.push(filters.province);
    }
    if (filters.min_price !== undefined) {
      wheres.push(`l.price >= $${p++}`);
      params.push(filters.min_price);
    }
    if (filters.max_price !== undefined) {
      wheres.push(`l.price <= $${p++}`);
      params.push(filters.max_price);
    }
    if (filters.city_id) {
      wheres.push(`l.city_id = $${p++}`);
      params.push(parseInt(filters.city_id, 10));
    }
    if (filters.brand) {
      // The public filter UI still uses display names from the static taxonomy;
      // newer clients may send a slug. Accept both.
      wheres.push(`EXISTS (
        SELECT 1 FROM vehicle_models vm_b
        JOIN brands b_b ON b_b.id = vm_b.brand_id
        WHERE vm_b.id = l.vehicle_model_id
          AND (b_b.slug = $${p} OR b_b.name ILIKE $${p + 1})
      )`);
      params.push(filters.brand, filters.brand);
      p += 2;
    }
    if (filters.model) {
      wheres.push(`EXISTS (SELECT 1 FROM vehicle_models vm_m WHERE vm_m.id = l.vehicle_model_id AND vm_m.name ILIKE $${p++})`);
      params.push(`%${filters.model}%`);
    }
    if (filters.year_from) {
      wheres.push(`l.year >= $${p++}`);
      params.push(parseInt(filters.year_from, 10));
    }
    if (filters.year_to) {
      wheres.push(`l.year <= $${p++}`);
      params.push(parseInt(filters.year_to, 10));
    }
    if (filters.seller_type) {
      if (filters.seller_type === 'personal') {
        wheres.push(`NOT EXISTS (SELECT 1 FROM dealer_profiles dp WHERE dp.user_id = l.user_id)`);
      } else if (filters.seller_type === 'dealership') {
        wheres.push(`EXISTS (SELECT 1 FROM dealer_profiles dp WHERE dp.user_id = l.user_id)`);
      }
    }
    if (filters.mileage_zero === '1') {
      wheres.push(`l.mileage = 0`);
    }
    if (filters.mileage_from) {
      wheres.push(`l.mileage >= $${p++}`);
      params.push(parseInt(filters.mileage_from, 10));
    }
    if (filters.mileage_to) {
      wheres.push(`l.mileage <= $${p++}`);
      params.push(parseInt(filters.mileage_to, 10));
    }
    if (filters.gearbox) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_g JOIN attributes a_g ON a_g.id = la_g.attribute_id WHERE la_g.listing_id = l.id AND a_g.name = 'gearbox' AND la_g.value = $${p++})`);
      params.push(filters.gearbox);
    }
    if (filters.has_photo === '1') {
      wheres.push(`EXISTS (SELECT 1 FROM listing_images li WHERE li.listing_id = l.id)`);
    }
    if (filters.has_price === '1') {
      wheres.push(`l.price > 0`);
    }
    if (filters.color) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_c JOIN attributes a_c ON a_c.id = la_c.attribute_id WHERE la_c.listing_id = l.id AND a_c.name = 'color' AND la_c.value = ANY(string_to_array($${p++}, ',')))`);
      params.push(filters.color);
    }
    if (filters.fuel_type) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_ft JOIN attributes a_ft ON a_ft.id = la_ft.attribute_id WHERE la_ft.listing_id = l.id AND a_ft.name = 'fuel_type' AND la_ft.value = $${p++})`);
      params.push(filters.fuel_type);
    }
    if (filters.special_case) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_sc JOIN attributes a_sc ON a_sc.id = la_sc.attribute_id WHERE la_sc.listing_id = l.id AND a_sc.name = 'special_case' AND la_sc.value = $${p++})`);
      params.push(filters.special_case);
    }
    if (filters.body_condition) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_bc JOIN attributes a_bc ON a_bc.id = la_bc.attribute_id WHERE la_bc.listing_id = l.id AND a_bc.name = 'body_condition' AND la_bc.value = $${p++})`);
      params.push(filters.body_condition);
    }
    if (filters.cylinders) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_cyl JOIN attributes a_cyl ON a_cyl.id = la_cyl.attribute_id WHERE la_cyl.listing_id = l.id AND a_cyl.name = 'cylinders' AND la_cyl.value = $${p++})`);
      params.push(filters.cylinders);
    }
    if (filters.drivetrain) {
      wheres.push(`EXISTS (SELECT 1 FROM listing_attributes la_dt JOIN attributes a_dt ON a_dt.id = la_dt.attribute_id WHERE la_dt.listing_id = l.id AND a_dt.name = 'drivetrain' AND la_dt.value = $${p++})`);
      params.push(filters.drivetrain);
    }

    const where = wheres.join(' AND ');
    const featuredFirst = '(l.is_featured AND (l.featured_until IS NULL OR l.featured_until > NOW())) DESC';
    let orderBy = `ORDER BY ${featuredFirst}, CASE WHEN l.title ILIKE $2 THEN 0 WHEN l.description ILIKE $2 THEN 1 ELSE 2 END, l.created_at DESC`;
    if (filters.sort === 'price_asc') orderBy = `ORDER BY ${featuredFirst}, l.price ASC`;
    else if (filters.sort === 'price_desc') orderBy = `ORDER BY ${featuredFirst}, l.price DESC`;
    else if (filters.sort === 'oldest') orderBy = `ORDER BY ${featuredFirst}, l.created_at ASC`;
    else if (filters.sort === 'newest') orderBy = `ORDER BY ${featuredFirst}, l.created_at DESC`;
    else if (filters.sort === 'views') orderBy = `ORDER BY ${featuredFirst}, l.views DESC`;
    else if (filters.sort === 'title') orderBy = `ORDER BY ${featuredFirst}, l.title ASC`;

    const page = filters.page || 1;
    const perPage = filters.perPage || 24;
    const offset = (page - 1) * perPage;

    const db = await getDb();
    const countRes = await db.query(`SELECT COUNT(*) as total FROM listings l WHERE ${where}`, params);
    const total = parseInt((countRes.rows[0] as { total: string }).total, 10);

    const { rows } = await db.query(
      `SELECT l.*, ${LISTING_CARD_FIELDS}
       FROM listings l
       ${LISTING_CARD_JOINS}
       WHERE ${where}
       ${orderBy}
       LIMIT $${p++} OFFSET $${p++}`,
      [...params, perPage, offset],
    );

    return { data: rows as ListingRow[], total, page, lastPage: Math.ceil(total / perPage) };
  }
}

export const listingRepo = new ListingRepository();
