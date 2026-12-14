'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { toast } from '@/components/common/Toast';
import { formatRelativeTime } from '@/lib/utils';

interface StoreOrder {
  id: number;
  storeId: string;
  storeName: string;
  buyerId: string;
  buyerName: string;
  items: Array<{ partId: number; quantity: number }>;
  total: number;
  status: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأیید شده',
  preparing: 'در حال آماده‌سازی',
  shipped: 'ارسال شده',
  delivered: 'تحویل شده',
  cancelled: 'لغو شده',
};

const STATUS_OPTIONS = Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }));

export default function StoreOrdersPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['store-orders'],
    queryFn: async () => {
      const res = await api.get('/store/orders');
      return res.data.data as StoreOrder[];
    },
  });

  const update = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await api.patch(`/store/orders/${id}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['store-orders'] });
      toast({ type: 'success', title: 'وضعیت به‌روزرسانی شد' });
    },
    onError: () => toast({ type: 'error', title: 'خطا', message: 'به‌روزرسانی سفارش انجام نشد.' }),
  });

  if (isLoading) {
    return <div className="h-40 rounded-2xl bg-surface-2 motion-safe:animate-pulse" />;
  }

  const orders = data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">سفارش‌ها</h1>
        <p className="text-sm text-muted-foreground mt-1">سفارش‌های ثبت‌شده برای فروشگاه شما</p>
      </div>

      {orders.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center border border-border-subtle">
          <p className="text-muted-foreground mb-1">هنوز سفارشی ثبت نشده است</p>
          <p className="text-xs text-muted-foreground">سفارش‌های خریداران پس از ثبت در این صفحه نمایش داده می‌شوند.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div key={order.id} className="glass rounded-2xl border border-border-subtle p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-foreground">سفارش #{order.id}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    خریدار: {order.buyerName || 'کاربر'} · {formatRelativeTime(order.createdAt)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {order.items.length.toLocaleString('fa-IR')} قلم کالا
                  </p>
                </div>
                <div className="text-left">
                  <p className="text-sm font-black text-foreground">{order.total.toLocaleString('fa-IR')} تومان</p>
                  <select
                    value={order.status}
                    onChange={(event) => update.mutate({ id: order.id, status: event.target.value })}
                    disabled={update.isPending}
                    className="mt-2 rounded-lg border border-border-subtle bg-surface-2 px-2 py-1.5 text-xs text-foreground"
                  >
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
