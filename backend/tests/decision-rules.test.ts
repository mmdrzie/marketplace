import { describe, expect, it } from 'vitest';
import { getImportQuote, getTco } from '../src/domain/services/decision/index.js';
import {
  DEFAULT_IMPORT_RATE_CARD,
  DEFAULT_TCO_ASSUMPTIONS,
  dutyRate,
  importMultiplier,
  median,
  quantile,
} from '../src/domain/services/decision/rules.js';

describe('decision rules', () => {
  it('applies duty by engine, fuel and age', () => {
    expect(dutyRate(2000, 'بنزین', true)).toBeCloseTo(0.4);
    expect(dutyRate(2800, 'بنزین', true)).toBeCloseTo(0.5);
    expect(dutyRate(3200, 'بنزین', true)).toBeCloseTo(0.65);
    expect(dutyRate(2000, 'برقی', true)).toBeCloseTo(0.04);
    expect(dutyRate(2000, 'هیبرید', true)).toBeCloseTo(0.35);
    expect(dutyRate(2000, 'بنزین', false)).toBeCloseTo(0.34);
  });

  it('maps import types to multipliers', () => {
    expect(importMultiplier('tarh_novin')).toBe(1);
    expect(importMultiplier('freezone')).toBeCloseTo(0.7);
    expect(importMultiplier('north')).toBeCloseTo(1.15);
  });

  it('computes medians and quantiles safely', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75);
    expect(quantile([], 0.5)).toBeNull();
  });
});

describe('import quote', () => {
  it('returns lines that add up to the total', () => {
    const quote = getImportQuote({
      basePriceUsd: 40000,
      exchangeRateToman: 68000,
      engineCc: 2000,
      fuel: 'بنزین',
      isNew: true,
      importType: 'tarh_novin',
    });
    expect(quote.total).toBeGreaterThan(0);
    expect(quote.lines.reduce((sum, line) => sum + line.amount, 0)).toBe(quote.total);
    expect(quote.effectiveRate).toBeGreaterThan(0);
    expect(quote.sensitivity.exchangeRate).toHaveLength(7);
  });

  it('honours a versioned rate card supplied by the repository', () => {
    const card = {
      ...DEFAULT_IMPORT_RATE_CARD,
      version: 'test-card',
      effectiveFrom: '2026-01-01',
      dutyBase: 0.5,
      vatRate: 0.09,
      clearanceToman: 10_000_000,
      transportToman: 5_000_000,
      commercialProfitRate: 0.1,
    };
    const quote = getImportQuote(
      {
        basePriceUsd: 10_000,
        exchangeRateToman: 60_000,
        engineCc: 1500,
        fuel: 'بنزین',
        isNew: true,
        importType: 'tarh_novin',
      },
      card,
    );
    expect(quote.rateCard.version).toBe('test-card');
    expect(quote.dutyRate).toBeCloseTo(0.5);
    expect(quote.vatRate).toBeCloseTo(0.09);
    expect(quote.lines.reduce((sum, line) => sum + line.amount, 0)).toBe(quote.total);
  });

  it('applies the freezone multiplier once', () => {
    const normal = getImportQuote({
      basePriceUsd: 40000,
      exchangeRateToman: 68000,
      engineCc: 2000,
      fuel: 'بنزین',
      isNew: true,
      importType: 'tarh_novin',
    });
    const freezone = getImportQuote({
      basePriceUsd: 40000,
      exchangeRateToman: 68000,
      engineCc: 2000,
      fuel: 'بنزین',
      isNew: true,
      importType: 'freezone',
    });
    expect(freezone.total).toBeLessThan(normal.total);
    expect(freezone.lines.reduce((sum, line) => sum + line.amount, 0)).toBe(freezone.total);
  });
});

describe('tco', () => {
  it('returns a five-year schedule and sensitivity', () => {
    const result = getTco({ priceToman: 4_850_000_000 });
    expect(result.years).toHaveLength(5);
    expect(result.totalCost).toBeGreaterThan(0);
    expect(result.monthly).toBeGreaterThan(0);
    expect(result.sensitivity).toHaveLength(4);
    expect(result.residualPct).toBeGreaterThan(0);
    expect(result.years[4].residualValue).toBeLessThan(result.years[0].residualValue);
  });

  it('honours versioned TCO assumptions', () => {
    const assumptions = {
      ...DEFAULT_TCO_ASSUMPTIONS,
      version: 'test-tco',
      years: 3,
      annualKm: 10_000,
      fuelPer100Km: 12,
      fuelPriceToman: 8_000,
    };
    const result = getTco({ priceToman: 1_000_000_000 }, assumptions);
    expect(result.assumptions.version).toBe('test-tco');
    expect(result.years).toHaveLength(3);
    expect(result.assumptions.annualKm).toBe(10_000);
    expect(result.assumptions.fuelPer100Km).toBe(12);
    expect(result.years[0].fuel).toBe(Math.round((10_000 * 12 * 8_000) / 100));
  });
});
