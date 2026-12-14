'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { toast } from '@/components/common/Toast';

interface Lead {
  id: number;
  name: string;
  national_code: string;
  phone: string;
  category: string;
  insurer: string;
  brand: string;
  model: string;
  model_year: string;
  status: string;
  created_at: string;
}

const STATUS_LABELS: Record<string, string> = {
  new: 'جدید',
  contacted: 'تماس گرفته شد',
  quoted: 'پیشنهاد ارسال شد',
  closed: 'بسته',
};

export default function AdminInsurancePage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-insurance'],
    queryFn: async () => (await api.get('/admin/insurance')).data.data as Lead[],
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await api.patch(`/admin/insurance/${id}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-insurance'] });
      toast({ type: 'success', title: 'وضعیت درخواست به‌روزرسانی شد' });
    },
    onError: () => toast({ type: 'error', title: 'به‌روزرسانی وضعیت ناموفق بود' }),
  });

  if (isLoading) return <div className="h-40 rounded-2xl bg-surface-2 motion-safe:animate-pulse" />;
  if (isError) return <p className="text-sm text-destructive">دریافت درخواست‌های بیمه ناموفق بود.</p>;

  const leads = data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">درخواست‌های بیمه</h1>
        <p className="text-sm text-muted-foreground mt-1">پیگیری سرنخ‌های ثبت‌شده از فرم بیمه.</p>
      </div>

      {leads.length === 0 ? (
        <div className="glass rounded-2xl border border-border-subtle p-10 text-center text-sm text-muted-foreground">
          هنوز درخواستی ثبت نشده است.
        </div>
      ) : (
        <div className="overflow-x-auto glass rounded-2xl border border-border-subtle">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground bg-surface-2/50">
              <tr>
                <th className="text-right p-3">نام</th>
                <th className="text-right p-3">موبایل</th>
                <th className="text-right p-3">خودرو / دسته</th>
                <th className="text-right p-3">بیمه‌گر</th>
                <th className="text-right p-3">تاریخ</th>
                <th className="text-right p-3">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id} className="border-t border-border/40">
                  <td className="p-3 text-foreground">{lead.name}</td>
                  <td className="p-3 text-muted-foreground" dir="ltr">{lead.phone}</td>
                  <td className="p-3 text-muted-foreground">{[lead.brand, lead.model, lead.category].filter(Boolean).join(' / ') || '—'}</td>
                  <td className="p-3 text-muted-foreground">{lead.insurer || '—'}</td>
                  <td className="p-3 text-muted-foreground">{new Date(lead.created_at).toLocaleDateString('fa-IR')}</td>
                  <td className="p-3">
                    <select
                      value={lead.status || 'new'}
                      onChange={(event) => updateStatus.mutate({ id: lead.id, status: event.target.value })}
                      className="rounded-lg border border-border bg-surface-2 px-2 py-1.5 text-xs text-foreground"
                      aria-label={`وضعیت درخواست ${lead.name}`}
                    >
                      {Object.entries(STATUS_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
