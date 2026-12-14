'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { ListingGrid } from '@/components/listing/ListingGrid';
import { StartConversationButton } from '@/components/listing/StartConversationButton';
const DealerReviews = dynamic(() => import('@/components/common/DealerReviews').then(mod => mod.DealerReviews));
import { AuthGate } from '@/components/common/AuthGate';
import { TrustBadge, getTier, getScore } from '@/components/common/TrustBadge';
import { StatChartCard } from '@/components/common/Charts';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { FadeIn } from '@/components/common/MotionDiv';
import Image from 'next/image';
import { formatDate } from '@/lib/utils';
import type { User, Listing } from '@/types';

export default function DealerStorefrontPage() {
  const { id } = useParams<{ id: string }>();

  const { data: apiUser } = useQuery({
    queryKey: queryKeys.dealers.profile(id),
    queryFn: async () => {
      const res = await api.get(`/dealers/${id}/profile`);
      return res.data.data as User;
    },
    enabled: !!id,
  });

  const { data: apiListings } = useQuery({
    queryKey: ['listings', 'seller', id],
    queryFn: async () => { const res = await api.get('/listings', { params: { seller_id: id } }); return res.data.data as Listing[]; },
    enabled: !!id,
  });

  const dealer = apiUser;
  const listings = apiListings ?? [];
  const firstPublishedListing = listings.find((listing) => listing.status === 'published') ?? listings[0];
  const dp = dealer?.dealer_profile;
  const isAgency = dealer?.role === 'agency';

  if (!dealer && !apiUser) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-20 h-20 rounded-3xl bg-surface-2 border border-border-subtle flex items-center justify-center mx-auto mb-4"><svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l1.5-4.5A1 1 0 015.45 4h13.1a1 1 0 01.95.5L21 9m-18 0h18m-18 0v10a1 1 0 001 1h16a1 1 0 001-1V9M9 20v-6h6v6" /></svg></div>
          <h1 className="text-2xl font-black text-foreground mb-2">فروشنده یافت نشد</h1>
          <p className="text-muted-foreground mb-6">این فروشنده در سیستم ثبت نشده است.</p>
          <Link href="/" className="btn btn-primary">بازگشت به صفحه اصلی</Link>
        </div>
      </div>
    );
  }

  const dealerStats = dealer as unknown as {
    listings_count?: number;
    avg_rating?: number;
    total_reviews?: number;
  } | undefined;
  const dealsCount = Number(dealerStats?.listings_count ?? 0);
  const score = getScore(dp?.is_verified, dealsCount, !!dp?.subscription_plan);
  const tier = getTier(dealsCount);

  return (
    <FadeIn>
      <div className="relative min-h-screen text-foreground overflow-hidden">
        <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] rounded-full blur-[130px] -z-0" style={{ backgroundColor: 'color-mix(in srgb, var(--color-accent-indigo) 8%, transparent)' }} />
        <div className="relative z-10">
          <Breadcrumbs />

          {/* Cover banner */}
          <div className="relative h-48 md:h-64 border-b border-border overflow-hidden" style={{ background: 'linear-gradient(to bottom right, color-mix(in srgb, var(--color-accent-blue) 40%, transparent), color-mix(in srgb, var(--color-accent-indigo) 30%, transparent), var(--color-background))' }}>
            <div className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(ellipse at top right, color-mix(in srgb, var(--color-accent-blue) 12%, transparent), transparent 60%)` }} />
          </div>

          <div className="max-w-7xl mx-auto px-4 pb-12 -mt-20 md:-mt-28 relative">
            {/* Profile header */}
            <div className="glass rounded-3xl border border-border-subtle p-6 md:p-8 mb-6">
              <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
                {/* Logo */}
                <div className="relative shrink-0">
                  {dp?.logo ? (
                    <div className="w-24 h-24 rounded-2xl p-0.5 bg-gradient-accent shadow-glow-accent">
                      <Image src={dp.logo} alt={dp.business_name} width={96} height={96} className="w-full h-full rounded-2xl object-cover border-2 border-background" />
                    </div>
                  ) : (
                    <div className="w-24 h-24 rounded-2xl bg-gradient-accent flex items-center justify-center text-3xl font-black text-white shadow-glow-accent">
                      {dp?.business_name?.[0] || dealer?.name?.[0] || '?'}
                    </div>
                  )}
                  {dp?.is_verified && (
                    <span className="absolute -top-1 -right-1 w-7 h-7 bg-success rounded-xl flex items-center justify-center border-2 border-background shadow-lg">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                    </span>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="text-2xl md:text-3xl font-black text-foreground">{dp?.business_name || dealer?.name || 'فروشنده'}</h1>
                    <span className={`text-[11px] font-bold px-3 py-1 rounded-full border ${isAgency ? 'bg-accent-indigo/15 text-accent-indigo border-accent-indigo/25' : 'bg-warning/15 text-warning border-warning/25'}`}>
                      {isAgency ? 'آژانس' : 'نمایندگی'}
                    </span>
                    <TrustBadge tier={tier} score={score} deals={dealsCount} verified={dp?.is_verified} />
                  </div>

                  {dp?.description && (
                    <p className="text-sm text-muted-foreground mt-2 leading-relaxed max-w-2xl">{dp.description}</p>
                  )}

                  <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground flex-wrap">
                    {dealer?.city && (
                      <span className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                        {dealer.city}
                      </span>
                    )}
                    <span className="flex items-center gap-1.5">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                      عضویت از {dealer?.created_at ? formatDate(dealer.created_at) : '-'}
                    </span>
                    {dp?.address && (
                      <span className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                        {dp.address}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action */}
                <div className="shrink-0 flex gap-2">
                  <AuthGate minimal message="برای ارسال پیام به فروشنده وارد حساب خود شوید">
                    {firstPublishedListing ? (
                      <StartConversationButton
                        listingId={firstPublishedListing.id}
                        listingTitle={firstPublishedListing.title}
                        sellerName={dealer?.name}
                      />
                    ) : (
                      <Link href="/listings" className="btn btn-glass text-sm">
                        مشاهده آگهی‌ها
                      </Link>
                    )}
                  </AuthGate>
                </div>
              </div>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              <StatChartCard title="آگهی منتشرشده" value={listings.filter((l) => l.status === 'published').length.toLocaleString('fa-IR')} color="var(--color-accent-blue)" />
              <StatChartCard title="نظرات ثبت‌شده" value={Number(dealerStats?.total_reviews ?? 0).toLocaleString('fa-IR')} color="var(--color-success)" />
              <StatChartCard title="میانگین امتیاز" value={dealerStats?.avg_rating ? Number(dealerStats.avg_rating).toFixed(1) : '—'} color="var(--color-warning)" />
              <StatChartCard title="عضویت از" value={dealer?.created_at ? formatDate(dealer.created_at) : '—'} color="var(--color-accent-indigo)" />
            </div>

            {/* Deals info bar */}
            {dp?.subscription_plan && (
              <div className="glass rounded-2xl border border-border-subtle px-5 py-3 mb-8 flex items-center gap-3 text-xs text-muted-foreground">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-accent-blue shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
                <span>اشتراک <strong className="text-foreground">{dp.subscription_plan === 'professional' ? 'حرفه‌ای' : 'پایه'}</strong> — اعتبار تا {dp.subscription_expires_at ? formatDate(dp.subscription_expires_at) : '-'}</span>
                {dp.listings_limit && <span className="mr-auto">ظرفیت باقیمانده: <strong className="text-foreground">{(dp.listings_limit - listings.length).toLocaleString('fa-IR')}</strong> آگهی</span>}
              </div>
            )}

            {/* Listings */}
            <section>
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-accent-blue" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>
                  <h2 className="text-lg font-black text-foreground">آگهی‌های فروشنده</h2>
                  <span className="text-xs text-muted-foreground bg-surface-2 px-2 py-0.5 rounded-full">{listings.length.toLocaleString('fa-IR')} آگهی</span>
                </div>
              </div>

              {listings.length > 0 ? (
                <ListingGrid listings={listings} />
              ) : (
                <div className="glass rounded-3xl p-12 text-center border border-border-subtle">
                  <div className="mb-3"><svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 mx-auto text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><polyline points="22,6 12,13 2,6" /></svg></div>
                  <p className="text-muted-foreground text-sm">هیچ آگهی فعالی برای این فروشنده یافت نشد.</p>
                </div>
              )}
            </section>

            {/* Reviews */}
            <section className="mt-8">
              <AuthGate message="برای مشاهده و ثبت نظر درباره این فروشنده وارد حساب خود شوید">
                <DealerReviews dealerId={id} />
              </AuthGate>
            </section>
          </div>
        </div>
      </div>
    </FadeIn>
  );
}
