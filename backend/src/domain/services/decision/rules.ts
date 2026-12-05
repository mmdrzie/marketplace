/**
 * Decision Center — versioned business rules.
 *
 * Money unit: Toman. Listing prices are stored in IRR; services convert at the
 * boundary. Import duties are an estimate, never an official quote.
 */

export type ImportRateCard = {
  version: string;
  effectiveFrom: string;
  dutyBase: number;
  dutyOver2500Add: number;
  dutyOver3000Add: number;
  dutyDieselAdd: number;
  dutyHybridSub: number;
  dutyElectric: number;
  usedMultiplier: number;
  vatRate: number;
  clearanceToman: number;
  transportToman: number;
  commercialProfitRate: number;
  freezoneMultiplier: number;
  northMultiplier: number;
  source: string | null;
};

export type TcoAssumptions = {
  version: string;
  effectiveFrom: string;
  years: number;
  annualKm: number;
  fuelPer100Km: number;
  fuelPriceToman: number;
  insuranceRate: number;
  maintenanceRate: number;
  taxRate: number;
  residualCurve: number[];
};

export const DEFAULT_IMPORT_RATE_CARD: ImportRateCard = {
  version: '1405-09-v1',
  effectiveFrom: '2026-11-01',
  dutyBase: 0.4,
  dutyOver2500Add: 0.1,
  dutyOver3000Add: 0.15,
  dutyDieselAdd: 0.05,
  dutyHybridSub: 0.05,
  dutyElectric: 0.04,
  usedMultiplier: 0.85,
  vatRate: 0.1,
  clearanceToman: 80_000_000,
  transportToman: 50_000_000,
  commercialProfitRate: 0.2,
  freezoneMultiplier: 0.7,
  northMultiplier: 1.15,
  source: 'نرخ‌نامه داخلی برآورد — جایگزین نرخ‌نامه رسمی نیست',
};

export const DEFAULT_TCO_ASSUMPTIONS: TcoAssumptions = {
  version: '1405-09-v1',
  effectiveFrom: '2026-11-01',
  years: 5,
  annualKm: 20_000,
  fuelPer100Km: 8,
  fuelPriceToman: 6_000,
  insuranceRate: 0.02,
  maintenanceRate: 0.008,
  taxRate: 0.001,
  residualCurve: [0.88, 0.8, 0.73, 0.67, 0.62],
};

/** @deprecated use DEFAULT_IMPORT_RATE_CARD */
export const IMPORT_RATE_CARD = DEFAULT_IMPORT_RATE_CARD;
/** @deprecated use DEFAULT_TCO_ASSUMPTIONS */
export const TCO_ASSUMPTIONS = DEFAULT_TCO_ASSUMPTIONS;

export function dutyRate(
  engineCc: number,
  fuel: string,
  isNew: boolean,
  card: ImportRateCard = DEFAULT_IMPORT_RATE_CARD,
): number {
  let rate = card.dutyBase;
  if (engineCc > 2500) rate += card.dutyOver2500Add;
  if (engineCc > 3000) rate += card.dutyOver3000Add;
  if (fuel === 'دیزل' || fuel === 'diesel') rate += card.dutyDieselAdd;
  if (fuel === 'برقی' || fuel === 'electric') rate = card.dutyElectric;
  if (fuel === 'هیبرید' || fuel === 'hybrid') rate -= card.dutyHybridSub;
  if (!isNew) rate *= card.usedMultiplier;
  return Math.max(0.04, rate);
}

export function importMultiplier(
  importType: string,
  card: ImportRateCard = DEFAULT_IMPORT_RATE_CARD,
): number {
  if (importType === 'freezone' || importType === 'منطقه آزاد') return card.freezoneMultiplier;
  if (importType === 'north' || importType === 'شمال') return card.northMultiplier;
  return 1;
}

export function roundToman(value: number): number {
  return Math.round(value);
}

export function median(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!clean.length) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

export function quantile(values: number[], q: number): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!clean.length) return null;
  const pos = (clean.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return clean[lo];
  return clean[lo] + (clean[hi] - clean[lo]) * (pos - lo);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
