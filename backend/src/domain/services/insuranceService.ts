

export interface InsuranceLeadInput {
  userId?: string | null;
  name: string;
  nationalCode?: string;
  phone: string;
  category?: string;
  insurer?: string;
  brand?: string;
  model?: string;
  year?: string;
  usage?: string;
  details?: Record<string, unknown>;
}

export class InsuranceService {
  async createLead(input: InsuranceLeadInput): Promise<{ id: number; created_at: string }> {
    const db = await (await import('../../config/database.js')).getDb();
    const { rows } = await db.query(
      `INSERT INTO insurance_leads
         (user_id, name, national_code, phone, category, insurer, brand, model, model_year, usage, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, created_at`,
      [
        input.userId ?? null,
        input.name,
        input.nationalCode ?? '',
        input.phone,
        input.category ?? '',
        input.insurer ?? '',
        input.brand ?? '',
        input.model ?? '',
        input.year ?? '',
        input.usage ?? '',
        JSON.stringify(input.details ?? {}),
      ],
    );
    return rows[0] as { id: number; created_at: string };
  }
}

export const insuranceService = new InsuranceService();
