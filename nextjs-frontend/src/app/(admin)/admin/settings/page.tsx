'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { useMemo, useState } from 'react';
import { queryKeys } from '@/lib/queryKeys';

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const labels: Record<string, string> = {
    maintenance_mode: 'حالت تعمیرات (سایت برای کاربران عادی بسته می‌شود)',
    max_listings_per_user: 'حداکثر آگهی فعال برای هر کاربر',
    default_listings_limit: 'حداکثر آگهی پیش‌فرض پلن پایه',
  };
  // `null` until the admin edits something, so the fetched values are the
  // source of truth without copying them into state in an effect.
  const [draft, setDraft] = useState<Record<string, string> | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.admin.settings,
    queryFn: async () => { const res = await api.get('/admin/settings'); return res.data.data; },
    staleTime: 60000,
  });

  const settings = useMemo(() => {
    if (draft) return draft;
    const initial: Record<string, string> = {};
    for (const s of (data ?? []) as Array<{ key: string; value: string }>) {
      initial[s.key] = String(s.value);
    }
    return initial;
  }, [data, draft]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const settingsArray = Object.entries(settings).map(([key, value]) => ({ key, value }));
      await api.put('/admin/settings', { settings: settingsArray });
    },
    onSuccess: () => {
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.settings });
    },
  });

  if (isLoading) {
    return <div className="space-y-3">{[...Array(8)].map((_, i) => <div key={i} className="h-12 bg-surface-2 rounded-xl motion-safe:animate-pulse" />)}</div>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-foreground">تنظیمات پلتفرم</h1>

      <div className="glass rounded-2xl p-6 max-w-lg">
        <div className="space-y-4">
          {(data as Array<{ key: string; value: string | boolean | number; type?: string }>)?.map((setting) => (
            <div key={setting.key}>
              <label className="block text-sm font-medium mb-1.5 text-foreground">{labels[setting.key] || setting.key}</label>
              {setting.type === 'boolean' ? (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={String(settings[setting.key]) === 'true'}
                    onChange={(e) => setDraft((prev) => ({ ...(prev ?? settings), [setting.key]: String(e.target.checked) }))}
                    className="h-4 w-4 rounded border-border"
                  />
                  فعال
                </label>
              ) : (
                <input
                  type={setting.type === 'integer' ? 'number' : 'text'}
                  value={settings[setting.key] || ''}
                  onChange={(e) => setDraft((prev) => ({ ...(prev ?? settings), [setting.key]: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-surface-2 border border-border-subtle rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-foreground"
                />
              )}
            </div>
          ))}
        </div>
        <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="btn btn-primary mt-6">
          {saveMutation.isPending ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
        </button>
      </div>
    </div>
  );
}
