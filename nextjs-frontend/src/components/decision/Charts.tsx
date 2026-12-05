'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type {
  DecisionListing,
  MarketDistributionRow,
  MarketHeatmapRow,
  MarketPoint,
  MatchCandidate,
  TcoYear,
  ValuationAdjustment,
} from '@/types/decision';

/* ------------------------------------------------------------------ */
/* formatting                                                          */
/* ------------------------------------------------------------------ */

export function fa(value: number, digits = 0): string {
  return Number(value).toLocaleString('fa-IR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function faYear(year: number | null | undefined): string {
  if (year == null) return '—';
  return Number(year).toLocaleString('fa-IR', { useGrouping: false });
}

export function compactToman(value: number | null | undefined, withUnit = true): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1_000_000_000) {
    const out = `${fa(value / 1_000_000_000, 2)} میلیارد`;
    return withUnit ? `${out} تومان` : out;
  }
  if (Math.abs(value) >= 1_000_000) {
    const out = `${fa(value / 1_000_000, 0)} میلیون`;
    return withUnit ? `${out} تومان` : out;
  }
  return `${fa(value)} تومان`;
}

export function shortToman(value: number): string {
  if (Math.abs(value) >= 1_000_000_000) return `${fa(value / 1_000_000_000, 1)} میلیارد`;
  if (Math.abs(value) >= 1_000_000) return `${fa(value / 1_000_000, 0)} میلیون`;
  return fa(value);
}

export function pct(value: number | null | undefined, withSign = true): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const sign = value > 0 && withSign ? '+' : value < 0 ? '−' : '';
  return `${sign}${fa(Math.abs(value), 1)}٪`;
}

export function gapClass(value: number | null | undefined): string {
  if (value == null) return 'dc-badge neutral';
  return value > 2 ? 'dc-badge bad' : value < -2 ? 'dc-badge good' : 'dc-badge neutral';
}

export function listingSubtitle(listing: DecisionListing): string {
  return [
    listing.year ? `مدل ${faYear(listing.year)}` : null,
    listing.mileage != null ? `${fa(listing.mileage)} کیلومتر` : null,
    listing.cityName || listing.provinceName,
    listing.gearbox,
  ]
    .filter(Boolean)
    .join(' · ');
}

/* ------------------------------------------------------------------ */
/* primitives                                                          */
/* ------------------------------------------------------------------ */

export function ChartCard({
  title,
  subtitle,
  badge,
  actions,
  footer,
  source,
  className,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  source?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('dc-chart-card', className)}>
      <div className="dc-chart-head">
        <div>
          <h3 className="dc-chart-title">{title}</h3>
          {subtitle ? <p className="dc-chart-sub">{subtitle}</p> : null}
        </div>
        {actions || badge}
      </div>
      {children}
      {footer ? <div className="dc-chart-foot">{footer}</div> : null}
      {source ? (
        <div className="dc-source">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v5M12 16h.01" />
          </svg>
          {source}
        </div>
      ) : null}
    </div>
  );
}

export function ScoreRing({
  value,
  size = 64,
  stroke = 5,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - Math.max(0, Math.min(100, value)) / 100);
  return (
    <div className="dc-score-ring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span>{fa(value)}</span>
      {label ? <small className="dc-score-small">{label}</small> : null}
    </div>
  );
}

export function Sparkline({ values, color = 'var(--color-primary)' }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const w = 150;
  const h = 24;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * w;
      const y = h - 2 - ((value - min) / range) * (h - 4);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={points} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* trend line                                                          */
/* ------------------------------------------------------------------ */

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function useElementWidth<T extends HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function TrendChart({ points }: { points: MarketPoint[] }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const data = useMemo(
    () =>
      points
        .map((point, index) => ({ ...point, index }))
        .filter((point): point is MarketPoint & { avgPrice: number; index: number } => point.avgPrice != null),
    [points],
  );
  const moving = useMemo(() => {
    return data.map((point, index) => {
      const start = Math.max(0, index - 2);
      const slice = data.slice(start, index + 1);
      return slice.reduce((sum, item) => sum + item.avgPrice, 0) / slice.length;
    });
  }, [data]);

  if (data.length < 2) {
    return (
      <div className="dc-empty" style={{ minHeight: 230 }}>
        <b>داده‌ی کافی برای روند وجود ندارد</b>
        <span>برای ساخت نمودار، حداقل دو ماه آگهی منتشرشده لازم است. با رشد آگهی‌ها این بخش کامل می‌شود.</span>
      </div>
    );
  }

  const W = Math.max(280, width);
  const H = 260;
  const pad = { top: 16, right: 14, bottom: 30, left: 52 };
  const all = data.flatMap((point) => [point.avgPrice, ...moving]);
  const min = Math.min(...all);
  const max = Math.max(...all);
  const padding = (max - min) * 0.12 || max * 0.04;
  const yMin = min - padding;
  const yMax = max + padding;
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const x = (index: number) => pad.left + (index / (data.length - 1)) * plotW;
  const y = (value: number) => pad.top + (1 - (value - yMin) / (yMax - yMin)) * plotH;
  const coords = data.map((point, index) => ({ x: x(index), y: y(point.avgPrice) }));
  const line = smoothPath(coords);
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;
  const movingPoints = moving.map((value, index) => ({ x: x(index), y: y(value) }));
  const ticks = Math.min(6, data.length);
  const labelEvery = Math.max(1, Math.ceil(data.length / ticks));

  return (
    <div ref={ref} className="dc-chart-body" style={{ minHeight: H }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="روند قیمت بازار">
        <defs>
          <linearGradient id="dc-trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((grid) => {
          const gy = pad.top + (plotH * grid) / 3;
          const value = yMax - ((yMax - yMin) * grid) / 3;
          return (
            <g key={grid}>
              <line x1={pad.left} y1={gy} x2={W - pad.right} y2={gy} stroke="var(--color-border-subtle)" strokeDasharray="2 5" />
              <text x={pad.left - 7} y={gy + 3} textAnchor="end" fill="var(--color-muted-foreground)" fontSize="9">
                {shortToman(value)}
              </text>
            </g>
          );
        })}
        <path d={area} fill="url(#dc-trend-fill)" />
        <path d={smoothPath(movingPoints)} fill="none" stroke="var(--color-amber)" strokeWidth="1.1" strokeDasharray="4 4" opacity="0.65" />
        <path d={line} fill="none" stroke="var(--color-primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((point, index) => {
          if (index % labelEvery !== 0 && index !== data.length - 1) return null;
          return (
            <text
              key={point.month}
              x={x(index)}
              y={H - 8}
              textAnchor={index === 0 ? 'start' : index === data.length - 1 ? 'end' : 'middle'}
              fill="var(--color-muted-foreground)"
              fontSize="9"
            >
              {point.label.replace('۱۴۰', '').trim()}
            </text>
          );
        })}
        <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r="4" fill="var(--color-primary)" stroke="var(--color-background)" strokeWidth="2" />
        {hover != null && data[hover] ? (
          <g>
            <line x1={coords[hover].x} y1={pad.top} x2={coords[hover].x} y2={pad.top + plotH} stroke="var(--color-foreground)" strokeDasharray="3 3" opacity="0.35" />
            <circle cx={coords[hover].x} cy={coords[hover].y} r="4" fill="var(--color-primary)" stroke="var(--color-background)" strokeWidth="2" />
          </g>
        ) : null}
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="transparent"
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const local = ((event.clientX - rect.left) / rect.width) * plotW;
            const index = Math.round((local / plotW) * (data.length - 1));
            setHover(Math.max(0, Math.min(data.length - 1, index)));
          }}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {hover != null && data[hover] ? (
        <div
          className="dc-chart-tip show"
          style={{
            left: `${(coords[hover].x / W) * 100}%`,
            top: `${(coords[hover].y / H) * 100}%`,
          }}
        >
          <span>{data[hover].label}</span>
          <b>{compactToman(data[hover].avgPrice)}</b>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* heatmap                                                             */
/* ------------------------------------------------------------------ */

export function Heatmap({ rows, months }: { rows: MarketHeatmapRow[]; months: string[] }) {
  const visible = rows.filter((row) => row.values.some((value) => value != null));
  if (!visible.length) {
    return (
      <div className="dc-empty">
        <b>داده‌ی ماهانه‌ی دسته‌ها موجود نیست</b>
        <span>پس از ثبت آگهی در چند ماه، تغییر ماهانه‌ی دسته‌ها اینجا نمایش داده می‌شود.</span>
      </div>
    );
  }
  return (
    <>
      <div className="dc-heatmap" style={{ gridTemplateColumns: `4.4rem repeat(${months.length}, minmax(0, 1fr))` }}>
        <div className="dc-hm-head" />
        {months.map((month) => (
          <div className="dc-hm-head" key={month}>{month}</div>
        ))}
        {visible.map((row) => (
          <div key={row.slug} style={{ display: 'contents' }}>
            <div className="dc-hm-label" title={row.name}>{row.name}</div>
            {row.values.map((value, index) => {
              if (value == null) return <div className="dc-hm-cell empty" key={`${row.slug}-${index}`}>—</div>;
              const intensity = Math.min(45, 10 + Math.abs(value) * 5);
              const background = value >= 0
                ? `color-mix(in srgb, var(--color-success) ${intensity}%, transparent)`
                : `color-mix(in srgb, var(--color-destructive) ${intensity}%, transparent)`;
              return (
                <div className="dc-hm-cell" key={`${row.slug}-${index}`} style={{ background }} title={`${row.name}: ${pct(value)}`}>
                  {pct(value)}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="dc-hm-legend">
        <span>کاهش</span>
        <span className="scale">
          <i style={{ background: 'color-mix(in srgb, var(--color-destructive) 55%, transparent)' }} />
          <i style={{ background: 'color-mix(in srgb, var(--color-destructive) 22%, transparent)' }} />
          <i style={{ background: 'var(--color-surface-2)' }} />
          <i style={{ background: 'color-mix(in srgb, var(--color-success) 22%, transparent)' }} />
          <i style={{ background: 'color-mix(in srgb, var(--color-success) 55%, transparent)' }} />
        </span>
        <span>افزایش</span>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* histogram / bar list                                                */
/* ------------------------------------------------------------------ */

export function Histogram({ bins, median }: { bins: MarketDistributionRow[]; median: number | null }) {
  if (!bins.length) return <div className="dc-empty"><b>داده‌ای برای توزیع قیمت نیست</b></div>;
  const max = Math.max(...bins.map((bin) => bin.count), 1);
  const peak = bins.reduce((best, bin, index) => (bin.count > bins[best].count ? index : best), 0);
  const medianPosition = median && bins.length
    ? Math.min(96, Math.max(4, ((median - bins[0].from) / Math.max(1, bins[bins.length - 1].to - bins[0].from)) * 100))
    : null;
  return (
    <>
      <div className="dc-hist">
        {bins.map((bin, index) => (
          <div
            key={`${bin.from}-${bin.to}`}
            className={cn('dc-hist-bar', index === peak && 'peak')}
            style={{ height: `${Math.max(3, (bin.count / max) * 88)}%` }}
            title={`${shortToman(bin.from)} تا ${shortToman(bin.to)}: ${fa(bin.share, 1)}٪`}
          >
            <span>{fa(bin.share, 1)}٪</span>
          </div>
        ))}
        {medianPosition != null ? <div className="dc-hist-median" style={{ right: `${medianPosition}%` }} /> : null}
      </div>
      <div className="dc-hist-labels">
        {bins.map((bin) => (
          <span key={`${bin.from}-label`}>{shortToman(bin.from)}</span>
        ))}
      </div>
    </>
  );
}

export function BarList({ items }: { items: Array<{ label: string; value: number; display: string }> }) {
  if (!items.length) return <div className="dc-empty"><b>داده‌ای موجود نیست</b></div>;
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <div className="dc-bar-list">
      {items.map((item) => (
        <div className="dc-bar-row" key={item.label}>
          <span className="lbl" title={item.label}>{item.label}</span>
          <span className="dc-bar-track"><span className="dc-bar-fill" style={{ width: `${(item.value / max) * 100}%` }} /></span>
          <span className="val dc-num">{item.display}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* score stack                                                         */
/* ------------------------------------------------------------------ */

const SCORE_LABELS: Array<{ key: keyof MatchCandidate['scoreBreakdown']; label: string; color: string }> = [
  { key: 'budget', label: 'بودجه', color: 'var(--color-primary)' },
  { key: 'value', label: 'ارزش بازار', color: 'var(--color-amber)' },
  { key: 'condition', label: 'وضعیت', color: 'var(--color-success)' },
  { key: 'supply', label: 'عرضه', color: 'var(--color-muted-foreground)' },
  { key: 'priorities', label: 'اولویت', color: 'var(--color-warning)' },
];

export function ScoreStack({ candidate }: { candidate: MatchCandidate }) {
  return (
    <>
      <div className="dc-score-stack">
        {SCORE_LABELS.map((item) => (
          <div className="dc-score-row" key={item.key}>
            <div className="top">
              <span>{item.label}</span>
              <b className="dc-num">{fa(candidate.scoreBreakdown[item.key])} / ۱۰۰</b>
            </div>
            <div className="dc-stack">
              <i style={{ width: `${candidate.scoreBreakdown[item.key]}%`, background: item.color }} />
            </div>
          </div>
        ))}
      </div>
      <div className="dc-tco-legend" style={{ marginTop: '0.45rem' }}>
        {SCORE_LABELS.map((item) => (
          <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* valuation                                                           */
/* ------------------------------------------------------------------ */

export function ValuationTrack({
  low,
  fair,
  high,
  asking,
}: {
  low: number | null;
  fair: number | null;
  high: number | null;
  asking: number | null;
}) {
  if (fair == null || low == null || high == null) return null;
  const span = Math.max(high - low, 1);
  const p25 = Math.min(92, Math.max(8, ((low - low) / span) * 84 + 8));
  const p75 = Math.min(92, Math.max(8, ((high - low) / span) * 84 + 8));
  const fairPos = Math.min(92, Math.max(8, ((fair - low) / span) * 84 + 8));
  const askPos = asking != null ? Math.min(96, Math.max(4, ((asking - low) / span) * 84 + 8)) : null;
  return (
    <>
      <div className="dc-val-track">
        <div className="dc-val-range" style={{ left: `${p25}%`, right: `${100 - p75}%` }} />
        <div className="dc-val-marker fair" style={{ left: `${fairPos}%` }} />
        {askPos != null ? <div className="dc-val-marker ask" style={{ left: `${askPos}%` }} title="قیمت درخواستی" /> : null}
      </div>
      <div className="dc-val-labels">
        <div><span>بازه‌ی پایین</span><b className="dc-num">{compactToman(low, false)}</b></div>
        <div className="center"><span>ارزش منصفانه</span><b className="dc-num">{compactToman(fair, false)}</b></div>
        <div className="left"><span>بازه‌ی بالا</span><b className="dc-num">{compactToman(high, false)}</b></div>
      </div>
    </>
  );
}

export function FactorChart({ items }: { items: ValuationAdjustment[] }) {
  if (!items.length) return <div className="dc-empty"><b>تعدیل خاصی اعمال نشد</b><span>نمونه‌های مشابه دقیقاً با مشخصات این خودرو هم‌خوان بوده‌اند.</span></div>;
  const max = Math.max(...items.map((item) => Math.abs(item.delta)), 1);
  return (
    <div className="dc-factors">
      {items.map((item) => {
        const width = (Math.abs(item.delta) / max) * 50;
        return (
          <div className="dc-factor-row" key={item.factor}>
            <span className="lbl" title={item.reason}>{item.reason}</span>
            <span className="dc-factor-track">
              <span className={cn('dc-factor-bar', item.delta >= 0 ? 'pos' : 'neg')} style={{ width: `${Math.max(width, 1)}%` }} />
            </span>
            <span className="val dc-num">{item.delta >= 0 ? '+' : '−'}{compactToman(Math.abs(item.delta), false)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ScatterPlot({
  comparables,
  selected,
  fair,
}: {
  comparables: DecisionListing[];
  selected: { mileage: number; price: number; title: string } | null;
  fair: number | null;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<DecisionListing | null>(null);
  const points = comparables.filter((item) => item.mileage != null);
  if (!points.length) return <div className="dc-empty"><b>آگهی مشابهی برای نقشه نیست</b><span>با افزایش نمونه‌های فعال، نقشه‌ی قیمت × کارکرد ساخته می‌شود.</span></div>;
  const priceOf = (item: DecisionListing) => item.sold ? item.soldPriceToman ?? item.priceToman : item.priceToman;
  const W = Math.max(280, width);
  const H = 235;
  const pad = { top: 14, right: 12, bottom: 28, left: 46 };
  const xs = points.map((item) => item.mileage as number).concat(selected ? [selected.mileage] : []);
  const ys = points.map((item) => priceOf(item)).concat(selected ? [selected.price] : []);
  const xMin = Math.max(0, Math.min(...xs) * 0.9);
  const xMax = Math.max(...xs, 1) * 1.08;
  const yMin = Math.min(...ys) * 0.9;
  const yMax = Math.max(...ys) * 1.06;
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const x = (value: number) => pad.left + ((value - xMin) / Math.max(1, xMax - xMin)) * plotW;
  const y = (value: number) => pad.top + (1 - (value - yMin) / Math.max(1, yMax - yMin)) * plotH;
  const n = points.length;
  let sx = 0; let sy = 0; let sxx = 0; let sxy = 0;
  points.forEach((item) => {
    const px = item.mileage as number;
    const py = priceOf(item);
    sx += px; sy += py; sxx += px * px; sxy += px * py;
  });
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1);
  const intercept = (sy - slope * sx) / n;
  const sel = selected;
  return (
    <div className="dc-scatter-wrap" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="نقشه قیمت و کارکرد آگهی‌های مشابه">
        {[0, 1, 2, 3].map((grid) => {
          const gy = pad.top + (plotH * grid) / 3;
          const value = yMax - ((yMax - yMin) * grid) / 3;
          return (
            <g key={grid}>
              <line x1={pad.left} y1={gy} x2={W - pad.right} y2={gy} stroke="var(--color-border-subtle)" strokeDasharray="2 5" />
              <text x={pad.left - 6} y={gy + 3} textAnchor="end" fill="var(--color-muted-foreground)" fontSize="9">{compactToman(value, false)}</text>
            </g>
          );
        })}
        <line x1={x(xMin)} y1={y(intercept + slope * xMin)} x2={x(xMax)} y2={y(intercept + slope * xMax)} stroke="var(--color-muted-foreground)" strokeWidth="1" strokeDasharray="5 5" opacity="0.5" />
        {points.map((item) => (
          <circle
            key={item.id}
            cx={x(item.mileage as number)}
            cy={y(priceOf(item))}
            r={item.sold ? 3.2 : 4}
            fill={item.sold ? 'color-mix(in srgb, var(--color-amber) 24%, transparent)' : 'color-mix(in srgb, var(--color-primary) 30%, transparent)'}
            stroke={item.sold ? 'var(--color-amber)' : 'var(--color-primary)'}
            strokeWidth="1.2"
            onPointerEnter={() => setHover(item)}
            onPointerLeave={() => setHover(null)}
          />
        ))}
        {sel ? (
          <>
            <circle cx={x(sel.mileage)} cy={y(sel.price)} r="6" fill="var(--color-amber)" stroke="var(--color-background)" strokeWidth="2" />
            <text x={x(sel.mileage)} y={y(sel.price) - 10} textAnchor="middle" fill="var(--color-amber)" fontSize="9">خودروی تو</text>
          </>
        ) : null}
        <text x={W - pad.right} y={H - 7} textAnchor="end" fill="var(--color-muted-foreground)" fontSize="9">کارکرد (هزار کیلومتر)</text>
        <text x={pad.left} y={H - 7} textAnchor="start" fill="var(--color-muted-foreground)" fontSize="9">{fa(xMin / 1000)}</text>
        <text x={(pad.left + W - pad.right) / 2} y={H - 7} textAnchor="middle" fill="var(--color-muted-foreground)" fontSize="9">{fa((xMin + xMax) / 2000)}</text>
        <text x={W - pad.right - 30} y={H - 7} textAnchor="end" fill="var(--color-muted-foreground)" fontSize="9">{fa(xMax / 1000)}</text>
        {fair != null ? (
          <line x1={pad.left} y1={y(fair)} x2={W - pad.right} y2={y(fair)} stroke="var(--color-amber)" strokeWidth="1" strokeDasharray="4 4" opacity="0.45" />
        ) : null}
      </svg>
      {hover ? (
        <div className="dc-chart-tip show" style={{ left: `${(x(hover.mileage as number) / W) * 100}%`, top: `${(y(hover.priceToman) / H) * 100}%` }}>
          <span>{hover.sold ? 'فروخته‌شده · ' : ''}{hover.title}</span>
          <b>{compactToman(priceOf(hover))}</b>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* TCO                                                                 */
/* ------------------------------------------------------------------ */

const TCO_COLORS = ['var(--color-primary)', 'var(--color-amber)', 'var(--color-success)', 'var(--color-muted-foreground)', 'var(--color-amber-bright)'];
const TCO_LABELS = ['استهلاک', 'سوخت', 'بیمه', 'نگهداری', 'عوارض'];

export function TcoBars({ years }: { years: TcoYear[] }) {
  if (!years.length) return null;
  const max = Math.max(...years.map((year) => year.total), 1);
  return (
    <>
      <div className="dc-tco-bars">
        {years.map((year) => (
          <div className="dc-tco-col" key={year.year}>
            <span className="total dc-num">{fa(year.total / 1_000_000)}</span>
            <div className="dc-tco-stack" style={{ height: `${Math.max(3, (year.total / max) * 82)}%` }}>
              {[year.depreciation, year.fuel, year.insurance, year.maintenance, year.taxes].map((value, index) => (
                <i key={TCO_LABELS[index]} style={{ height: `${(value / Math.max(1, year.total)) * 100}%`, background: TCO_COLORS[index] }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="dc-tco-labels">
        {years.map((year) => <span key={year.year}>سال {fa(year.year)}</span>)}
      </div>
      <div className="dc-tco-legend">
        {TCO_LABELS.map((label, index) => <span key={label}><i style={{ background: TCO_COLORS[index] }} />{label}</span>)}
      </div>
    </>
  );
}

export function Donut({
  items,
  centerValue,
  centerLabel,
}: {
  items: Array<{ label: string; value: number; color: string }>;
  centerValue: string;
  centerLabel: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  const size = 128;
  const stroke = 17;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const segments = items.map((item, index) => {
    const length = (item.value / total) * circumference;
    const offset = items
      .slice(0, index)
      .reduce((sum, previous) => sum + (previous.value / total) * circumference, 0);
    return { ...item, length, offset };
  });
  return (
    <>
      <div className="dc-donut">
        <svg viewBox={`0 0 ${size} ${size}`}>
          {segments.map((item) => (
            <circle
              key={item.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={item.color}
              strokeWidth={stroke}
              strokeDasharray={`${item.length.toFixed(1)} ${(circumference - item.length).toFixed(1)}`}
              strokeDashoffset={(-item.offset).toFixed(1)}
            />
          ))}
        </svg>
        <div className="dc-donut-center">
          <div><b className="dc-num">{centerValue}</b><span>{centerLabel}</span></div>
        </div>
      </div>
      <div className="dc-donut-legend">
        {items.map((item) => (
          <span key={item.label}><i style={{ background: item.color }} />{item.label} {fa(Math.round((item.value / total) * 100))}٪</span>
        ))}
      </div>
    </>
  );
}

export function Tornado({ items }: { items: Array<{ label: string; low: number; high: number }> }) {
  if (!items.length) return null;
  const max = Math.max(...items.flatMap((item) => [Math.abs(item.low), Math.abs(item.high)]), 1);
  return (
    <div className="dc-tornado">
      {items.map((item) => (
        <div className="dc-tor-row" key={item.label}>
          <span className="lbl">{item.label}</span>
          <span className="dc-tor-side left"><span className="bar" style={{ width: `${(Math.abs(item.low) / max) * 100}%` }} /></span>
          <span className="dc-tor-side right"><span className="bar" style={{ width: `${(Math.abs(item.high) / max) * 100}%` }} /></span>
          <span className="val dc-num">{compactToman(Math.min(item.low, item.high), false)} / {compactToman(Math.max(item.low, item.high), false)}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* import                                                              */
/* ------------------------------------------------------------------ */

export function Waterfall({
  items,
  totalLabel = 'تمام‌شده',
}: {
  items: Array<{ label: string; value: number }>;
  totalLabel?: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const max = Math.max(total, 1);
  const rows = items.map((item, index) => {
    const start = items.slice(0, index).reduce((sum, previous) => sum + previous.value, 0);
    const end = start + item.value;
    return {
      ...item,
      left: (Math.min(start, end) / max) * 100,
      width: (Math.abs(item.value) / max) * 100,
    };
  });
  return (
    <div className="dc-factors">
      {rows.map((item) => (
        <div className="dc-factor-row" key={item.label}>
          <span className="lbl" title={item.label}>{item.label}</span>
          <span className="dc-factor-track">
            <span className={cn('dc-factor-bar', item.value >= 0 ? 'pos' : 'neg')} style={{ left: `${item.left}%`, width: `${Math.max(item.width, 1)}%` }} />
          </span>
          <span className="val dc-num">{compactToman(item.value, false)}</span>
        </div>
      ))}
      <div className="dc-factor-row" style={{ fontWeight: 700 }}>
        <span className="lbl" style={{ color: 'var(--color-foreground)' }}>{totalLabel}</span>
        <span className="dc-factor-track"><span className="dc-factor-bar pos" style={{ left: 0, width: '100%', background: 'var(--color-primary)' }} /></span>
        <span className="val dc-num" style={{ color: 'var(--color-primary)' }}>{compactToman(total, false)}</span>
      </div>
    </div>
  );
}

export function SensitivityChart({
  points,
  current,
}: {
  points: Array<{ exchangeRate: number; total: number }>;
  current: number;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  if (points.length < 2) return null;
  const W = Math.max(280, width);
  const H = 185;
  const pad = { top: 14, right: 12, bottom: 26, left: 46 };
  const values = points.map((point) => point.total);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const x = (index: number) => pad.left + (index / (points.length - 1)) * plotW;
  const y = (value: number) => pad.top + (1 - (value - min) / Math.max(1, max - min)) * plotH;
  const currentIndex = points.reduce((best, point, index) => {
    return Math.abs(point.exchangeRate - current) < Math.abs(points[best].exchangeRate - current) ? index : best;
  }, 0);
  const pointsPath = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)} ${y(point.total).toFixed(1)}`).join(' ');
  return (
    <div ref={ref} className="dc-chart-body">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="حساسیت هزینه به نرخ ارز">
        {[0, 1, 2].map((grid) => {
          const gy = pad.top + (plotH * grid) / 2;
          const value = max - ((max - min) * grid) / 2;
          return (
            <g key={grid}>
              <line x1={pad.left} y1={gy} x2={W - pad.right} y2={gy} stroke="var(--color-border-subtle)" strokeDasharray="2 5" />
              <text x={pad.left - 6} y={gy + 3} textAnchor="end" fill="var(--color-muted-foreground)" fontSize="9">{compactToman(value, false)}</text>
            </g>
          );
        })}
        <path d={pointsPath} fill="none" stroke="var(--color-amber)" strokeWidth="2" strokeLinejoin="round" />
        <circle cx={x(currentIndex)} cy={y(points[currentIndex].total)} r="4" fill="var(--color-amber)" stroke="var(--color-background)" strokeWidth="2" />
        {points.map((point, index) => (
          <text key={point.exchangeRate} x={x(index)} y={H - 7} textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'} fill="var(--color-muted-foreground)" fontSize="8">
            {fa(point.exchangeRate / 1000)}
          </text>
        ))}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* decision matrix                                                     */
/* ------------------------------------------------------------------ */

const MATRIX_CRITERIA: Array<{ key: keyof MatchCandidate['scoreBreakdown']; label: string }> = [
  { key: 'budget', label: 'بودجه' },
  { key: 'value', label: 'ارزش بازار' },
  { key: 'condition', label: 'وضعیت' },
  { key: 'supply', label: 'عرضه' },
  { key: 'priorities', label: 'اولویت' },
];

export function DecisionMatrix({
  candidates,
  selectedKey,
}: {
  candidates: MatchCandidate[];
  selectedKey: string | null;
}) {
  if (!candidates.length) return <div className="dc-empty"><b>گزینه‌ای برای ماتریس نیست</b></div>;
  return (
    <table className="dc-matrix">
      <thead>
        <tr>
          <th>معیار</th>
          {candidates.slice(0, 3).map((candidate) => <th key={candidate.key}>{candidate.title.split('،')[0]}</th>)}
        </tr>
      </thead>
      <tbody>
        {MATRIX_CRITERIA.map((criterion) => (
          <tr key={criterion.key}>
            <td>{criterion.label}</td>
            {candidates.slice(0, 3).map((candidate) => {
              const value = candidate.scoreBreakdown[criterion.key];
              const cls = value >= 80 ? 'good' : value >= 60 ? 'mid' : 'low';
              return (
                <td key={candidate.key}>
                  <span className={cn('cell', cls, selectedKey === candidate.key && 'best')}>{fa(value)}</span>
                </td>
              );
            })}
          </tr>
        ))}
        <tr>
          <td style={{ fontWeight: 700, color: 'var(--color-foreground)' }}>امتیاز کل</td>
          {candidates.slice(0, 3).map((candidate) => (
            <td key={candidate.key}>
              <span className={cn('cell', candidate.score >= 78 ? 'good' : candidate.score >= 65 ? 'mid' : 'low', selectedKey === candidate.key && 'best')}>{fa(candidate.score)}</span>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}
