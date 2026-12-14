import type { Context } from 'hono';
import { userRepo } from '../../../repositories/user.js';
import { AppError } from '../../../errors.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { getDb } from '../../../config/database.js';

const USER_COLUMNS = `id, email, name, role, status, phone, city, email_verified_at, phone_verified_at, created_at, updated_at`;

export class AdminController {
  async listUsers(c: Context): Promise<Response> {
    const d = await getDb();
    const search = (c.req.query('search') || '').trim();
    const role = (c.req.query('role') || '').trim();
    const conditions: string[] = ['deleted_at IS NULL'];
    const values: unknown[] = [];
    let idx = 1;
    if (search) {
      conditions.push(`(email ILIKE $${idx} OR name ILIKE $${idx})`);
      values.push(`%${search}%`);
      idx++;
    }
    if (role) {
      conditions.push(`role = $${idx++}`);
      values.push(role);
    }
    const { rows } = await d.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT 500`,
      values,
    );
    return c.json({ success: true, data: rows });
  }

  async createUser(c: Context): Promise<Response> {
    const { email, password, name, role, phone } = await c.req.json();
    const normalizedEmail = typeof email === 'string' && email.trim()
      ? email.trim().toLowerCase()
      : `admin_${crypto.randomUUID().slice(0, 12)}@bazaar.local`;
    if (!password || String(password).length < 8) {
      throw AppError.validation('Password must be at least 8 characters');
    }
    const existing = await userRepo.findByEmail(normalizedEmail);
    if (existing) throw AppError.resourceConflict('Email already exists');
    const passwordHash = await bcrypt.hash(String(password), 12);
    const id = crypto.randomUUID();
    const created = await userRepo.create({
      id,
      email: normalizedEmail,
      password_hash: passwordHash,
      name,
      phone: phone ?? null,
      role: role ?? 'user',
      city: null,
    });
    // userRepo.create uses RETURNING *; never leak the password hash.
    return c.json({
      success: true,
      data: {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        phone: created.phone,
        status: created.status,
      },
    }, 201);
  }

  async updateUser(c: Context): Promise<Response> {
    const id = c.req.param('id');
    if (!id) throw AppError.notFound('User not found');
    const data = await c.req.json();
    const user = await userRepo.findById(id);
    if (!user) throw AppError.notFound('User not found');

    const COLUMNS: Record<string, string> = {
      name: 'name',
      role: 'role',
      status: 'status',
      phone: 'phone',
      city: 'city',
    };
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      const column = COLUMNS[key];
      if (value === undefined || !column) continue;
      fields.push(`${column} = $${idx++}`);
      values.push(value);
    }
    if (!fields.length) {
      return c.json({
        success: true,
        data: {
          id: user.id, email: user.email, name: user.name, role: user.role,
          status: user.status, phone: user.phone, city: user.city,
        },
      });
    }
    values.push(id);
    const d = await getDb();
    const { rows } = await d.query(
      `UPDATE users SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${idx} RETURNING ${USER_COLUMNS}`,
      values,
    );
    return c.json({ success: true, data: rows[0] });
  }

  async updateUserRole(c: Context): Promise<Response> {
    const id = c.req.param('id');
    if (!id) throw AppError.notFound('User not found');
    const { role } = await c.req.json();
    const user = await userRepo.findById(id);
    if (!user) throw AppError.notFound('User not found');
    const d = await getDb();
    const { rows } = await d.query(
      `UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2 RETURNING ${USER_COLUMNS}`,
      [role, id],
    );
    return c.json({ success: true, data: rows[0] });
  }
}
