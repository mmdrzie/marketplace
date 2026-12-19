'use client';

import { useState, useEffect, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { toast } from '@/components/common/Toast';
import { FadeIn } from '@/components/common/MotionDiv';
import { usePushNotifications } from '@/hooks/usePushNotifications';

const CHANNELS = [
  { key: 'email_enabled', label: 'ایمیل', desc: 'اطلاع‌رسانی و لینک‌های امنیتی از طریق ایمیل' },
  { key: 'sms_enabled', label: 'پیامک', desc: 'اعلان‌های مهم و کدهای تأیید از طریق پیامک' },
  { key: 'push_enabled', label: 'اعلان مرورگر (Push)', desc: 'اعلان فوری روی دستگاه شما' },
  { key: 'marketing_enabled', label: 'پیام‌های تبلیغاتی', desc: 'پیشنهادها و اخبار محصولات' },
] as const;

type ChannelKey = (typeof CHANNELS)[number]['key'];
type PreferenceValue = Record<ChannelKey, boolean>;

const defaultPrefs: PreferenceValue = {
  email_enabled: true,
  sms_enabled: false,
  push_enabled: true,
  marketing_enabled: false,
};

export default function NotificationSettingsPage() {
  const [prefs, setPrefs] = useState<PreferenceValue>(defaultPrefs);
  const initializedRef = useRef<boolean | null>(null);
  const [changed, setChanged] = useState(false);
  const push = usePushNotifications();

  const { data } = useQuery({
    queryKey: queryKeys.auth.notifications,
    queryFn: async () => {
      const res = await api.get('/me/notification-preferences');
      return res.data.data;
    },
    staleTime: 60000,
    retry: 0,
  });

  useEffect(() => {
    if (data && initializedRef.current == null) {
      initializedRef.current = true;
      const merged: PreferenceValue = { ...defaultPrefs };
      for (const channel of CHANNELS) {
        const value = (data as Record<string, unknown>)[channel.key];
        if (typeof value === 'boolean') merged[channel.key] = value;
      }
      queueMicrotask(() => setPrefs(merged));
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async (payload: PreferenceValue) => {
      // The API stores flat channel flags; sending a nested matrix silently
      // dropped every field in the old implementation.
      await api.put('/me/notification-preferences', payload);
    },
    onSuccess: () => {
      setChanged(false);
      toast({ type: 'success', title: 'تنظیمات اعلان ذخیره شد' });
    },
    onError: () => {
      toast({ type: 'error', title: 'خطا در ذخیره تنظیمات' });
    },
  });

  const toggle = (channel: ChannelKey) => {
    setPrefs((prev) => ({ ...prev, [channel]: !prev[channel] }));
    setChanged(true);
  };

  return (
    <FadeIn>
      <div className="relative min-h-screen text-foreground overflow-hidden">
        <div className="absolute bottom-0 right-1/4 w-[400px] h-[400px] bg-primary/5 rounded-full blur-[130px] z-0 pointer-events-none" />

        <div className="relative z-10 max-w-3xl mx-auto w-full px-4 py-12 md:py-16 space-y-8">

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-2 border border-border bg-surface/40 px-4 py-1.5 rounded-full text-xs text-muted-foreground mb-4 backdrop-blur-sm">
                <span className="w-1.5 h-1.5 bg-primary rounded-full motion-safe:animate-pulse" />
                NOTIFICATION SETTINGS
              </span>
              <h1 className="text-3xl md:text-4xl font-bold tracking-tighter text-foreground">تنظیمات اعلان‌ها</h1>
              <p className="text-muted-foreground mt-2 text-sm md:text-base font-light">مشخص کنید چه اعلان‌هایی و از چه طریقی دریافت کنید.</p>
            </div>
          </div>

          <div className="glass rounded-3xl p-6 md:p-10 shadow-xl border border-border-subtle space-y-6">
            {CHANNELS.map((channel) => {
              const enabled = prefs[channel.key];
              return (
                <div key={channel.key} className="pb-6 border-b border-border last:border-b-0 last:pb-0">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-foreground">{channel.label}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{channel.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={channel.label}
                      onClick={() => toggle(channel.key)}
                      className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors ${enabled ? 'chrome-surface bg-primary border-primary' : 'bg-surface-2 border-border'}`}
                    >
                      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${enabled ? 'right-6' : 'right-0.5'}`} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="glass rounded-3xl p-6 md:p-8 border border-border-subtle">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-foreground">اعلان مرورگر (Push)</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {!push.supported
                    ? 'مرورگر شما از اعلان Push پشتیبانی نمی‌کند.'
                    : !push.configured
                      ? 'سرویس Push روی سرور پیکربندی نشده است.'
                      : 'برای دریافت اعلان پیام‌ها و وضعیت آگهی، اجازه اعلان را فعال کنید.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => (push.subscribed ? push.unsubscribe() : push.subscribe())}
                disabled={!push.supported || !push.configured || push.loading}
                className={`h-11 px-5 rounded-xl text-sm font-medium transition-colors disabled:opacity-50 ${
                  push.subscribed ? 'btn btn-ghost border border-border' : 'btn btn-primary'
                }`}
              >
                {push.loading ? 'در حال انجام...' : push.subscribed ? 'غیرفعال‌کردن اعلان' : 'فعال‌سازی اعلان مرورگر'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => saveMutation.mutate(prefs)}
              disabled={!changed || saveMutation.isPending}
              className="h-12 px-8 rounded-xl btn btn-primary font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2"
            >
              {saveMutation.isPending ? (
                <><div className="follow-the-leader scale-50"><div></div><div></div><div></div><div></div><div></div></div> در حال ذخیره...</>
              ) : (
                <><svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg> ذخیره تنظیمات</>
              )}
            </button>
          </div>
        </div>
      </div>
    </FadeIn>
  );
}
