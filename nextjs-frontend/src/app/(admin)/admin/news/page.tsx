'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import api from '@/lib/api';
import { formatDate, toPersianNumber } from '@/lib/utils';

interface SourceRow {
  slug: string;
  name: string;
  is_active: boolean;
  category_hint: string;
  last_status: string | null;
  last_error: string | null;
  last_fetched_at: string | null;
  next_retry_at: string | null;
  consecutive_failures: number;
}

interface RunRow {
  id: number;
  trigger: string;
  status: 'ok' | 'partial' | 'error';
  sources_total: number;
  sources_ok: number;
  sources_failed: number;
  items_fetched: number;
  items_new: number;
  items_duplicate: number;
  items_skipped: number;
  errors: Array<{ source: string; message: string }>;
  started_at: string;
  finished_at: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  ok: 'موفق',
  partial: 'ناقص',
  error: 'ناموفق',
};

export default function AdminNewsPage() {
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/admin/news/status');
      const data = response.data?.data ?? {};
      setSources(Array.isArray(data.sources) ? data.sources : []);
      setRuns(Array.isArray(data.runs) ? data.runs : []);
      setError(null);
    } catch {
      setError('دریافت وضعیت خبرگیری ناموفق بود');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchStatus = async () => {
      try {
        const response = await api.get('/admin/news/status');
        if (cancelled) return;
        const data = response.data?.data ?? {};
        setSources(Array.isArray(data.sources) ? data.sources : []);
        setRuns(Array.isArray(data.runs) ? data.runs : []);
        setError(null);
      } catch {
        if (!cancelled) setError('دریافت وضعیت خبرگیری ناموفق بود');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const resetSource = async (slug: string) => {
    setBusySlug(slug);
    try {
      await api.post(`/admin/news/sources/${slug}/reset`);
      await load();
    } catch {
      setError('ریست منبع ناموفق بود');
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground md:text-2xl">پایش خبرگیری خودکار</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            وضعیت منابع RSS، اجراهای اخیر و ریست backoff منابع ناموفق.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="btn btn-outline btn-sm inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          به‌روزرسانی
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <section className="glass rounded-2xl p-4 md:p-5">
        <h2 className="mb-3 text-sm font-bold text-foreground">منابع ({toPersianNumber(sources.length)})</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border-subtle">
                <th className="pb-2 font-medium">منبع</th>
                <th className="pb-2 font-medium">وضعیت</th>
                <th className="pb-2 font-medium">آخرین دریافت</th>
                <th className="pb-2 font-medium">خطای متوالی</th>
                <th className="pb-2 font-medium">تلاش بعدی</th>
                <th className="pb-2 font-medium">خطا</th>
                <th className="pb-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => (
                <tr key={source.slug} className="border-b border-border-subtle/60 last:border-0">
                  <td className="py-2.5">
                    <div className="font-medium text-foreground">{source.name}</div>
                    <div className="text-[11px] text-muted-foreground">{source.slug}</div>
                  </td>
                  <td className="py-2.5">
                    <span
                      className={
                        source.last_status === 'ok'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : source.last_status === 'error'
                            ? 'text-destructive'
                            : 'text-muted-foreground'
                      }
                    >
                      {source.last_status === 'ok' ? 'سالم' : source.last_status === 'error' ? 'خطا' : '—'}
                    </span>
                  </td>
                  <td className="py-2.5 tabular-nums text-muted-foreground">
                    {source.last_fetched_at ? formatDate(source.last_fetched_at) : '—'}
                  </td>
                  <td className="py-2.5 tabular-nums">{toPersianNumber(source.consecutive_failures ?? 0)}</td>
                  <td className="py-2.5 tabular-nums text-muted-foreground">
                    {source.next_retry_at ? formatDate(source.next_retry_at) : '—'}
                  </td>
                  <td className="max-w-[220px] truncate py-2.5 text-muted-foreground" title={source.last_error ?? ''}>
                    {source.last_error ?? '—'}
                  </td>
                  <td className="py-2.5">
                    {source.consecutive_failures > 0 && (
                      <button
                        type="button"
                        onClick={() => void resetSource(source.slug)}
                        disabled={busySlug === source.slug}
                        className="btn btn-ghost btn-sm inline-flex items-center gap-1"
                        title="ریست backoff"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        ریست
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="glass rounded-2xl p-4 md:p-5">
        <h2 className="mb-3 text-sm font-bold text-foreground">اجراهای اخیر</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border-subtle">
                <th className="pb-2 font-medium">#</th>
                <th className="pb-2 font-medium">نوع</th>
                <th className="pb-2 font-medium">وضعیت</th>
                <th className="pb-2 font-medium">منابع</th>
                <th className="pb-2 font-medium">جدید</th>
                <th className="pb-2 font-medium">تکراری</th>
                <th className="pb-2 font-medium">ردشده</th>
                <th className="pb-2 font-medium">زمان</th>
                <th className="pb-2 font-medium">خطاها</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id} className="border-b border-border-subtle/60 last:border-0">
                  <td className="py-2.5 tabular-nums">{toPersianNumber(run.id)}</td>
                  <td className="py-2.5 text-muted-foreground">{run.trigger}</td>
                  <td className="py-2.5">
                    {STATUS_LABELS[run.status] ?? run.status}
                  </td>
                  <td className="py-2.5 tabular-nums">
                    {toPersianNumber(run.sources_ok)}/{toPersianNumber(run.sources_total)}
                  </td>
                  <td className="py-2.5 tabular-nums">{toPersianNumber(run.items_new)}</td>
                  <td className="py-2.5 tabular-nums">{toPersianNumber(run.items_duplicate)}</td>
                  <td className="py-2.5 tabular-nums">{toPersianNumber(run.items_skipped)}</td>
                  <td className="py-2.5 tabular-nums text-muted-foreground">
                    {formatDate(run.started_at)}
                  </td>
                  <td className="max-w-[240px] truncate py-2.5 text-muted-foreground" title={run.errors.map((e) => `${e.source}: ${e.message}`).join('\n')}>
                    {run.errors.length ? `${toPersianNumber(run.errors.length)} خطا` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
