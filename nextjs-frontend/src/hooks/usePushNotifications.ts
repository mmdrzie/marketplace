'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import api from '@/lib/api';

const noopSubscribe = () => () => {};
const getPushSupported = () =>
  typeof window !== 'undefined' &&
  'Notification' in window &&
  'serviceWorker' in navigator &&
  'PushManager' in window;
const getPushSupportedServer = () => false;


function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from(rawData.split('').map((c) => c.charCodeAt(0)));
}

export function usePushNotifications() {
  // Capability check via useSyncExternalStore: false during SSR/hydration,
  // true on the client, without a setState-in-effect cascade.
  const supported = useSyncExternalStore(noopSubscribe, getPushSupported, getPushSupportedServer);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let alive = true;
    api.get('/notifications/vapid-public-key')
      .then((res) => {
        if (!alive) return;
        setPublicKey(res.data.data?.publicKey || null);
        return navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription());
      })
      .then((subscription) => {
        if (alive) setSubscribed(!!subscription);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [supported]);

  const subscribe = async () => {
    if (!supported || !publicKey) return;
    setLoading(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return;
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) await existing.unsubscribe();
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      await api.post('/notifications/push-subscribe', { subscription: JSON.stringify(subscription) });
      setSubscribed(true);
    } catch (err) {
      console.warn('[push] subscription failed:', err);
    } finally {
      setLoading(false);
    }
  };

  const unsubscribe = async () => {
    setLoading(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      await api.delete('/notifications/push-subscribe').catch(() => {});
      setSubscribed(false);
    } finally {
      setLoading(false);
    }
  };

  return { supported, subscribed, loading, subscribe, unsubscribe, configured: !!publicKey };
}
