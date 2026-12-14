'use client';

import { memo } from 'react';
import Link from 'next/link';
import { Camera, Eye, ShieldCheck } from 'lucide-react';
import { Listing } from '@/types';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { StatusBadge } from '@/components/common/StatusBadge';
import { formatRelativeTime } from '@/lib/utils';
import { ShareButton } from '@/components/listing/ShareButton';
import { FavoriteButton } from '@/components/listing/FavoriteButton';
import { CompareButton } from '@/components/listing/CompareButton';
import { ListingSpecs } from '@/components/listing/ListingSpecs';
import { SubmitListingAction } from '@/components/listing/SubmitListingAction';
import Image from 'next/image';
import { use3DTilt } from '@/hooks/use3DTilt';

interface ListingCardProps {
  listing: Listing;
  showStatus?: boolean;
  priority?: boolean;
  /** Cloned cards in a carousel must not reuse a view-transition name. */
  enableViewTransition?: boolean;
  /** Grid is the default home card; list is the compact search row. */
  layout?: 'grid' | 'list';
}

export const ListingCard = memo(function ListingCard({ listing, showStatus = false, priority = false, enableViewTransition = true, layout = 'grid' }: ListingCardProps) {
  const tiltRef = use3DTilt({ maxTilt: layout === 'list' ? 2 : 6, lerp: 0.07 });
  const sellerInitial = (listing.seller_name || 'ف').trim().charAt(0);
  const views = listing.views || 0;

  const imageContent = (
    <>
      {listing.primary_image ? (
        <Image
          src={listing.primary_image}
          alt={listing.title}
          fill
          priority={priority}
          sizes={layout === 'list' ? '(max-width: 640px) 100vw, 300px' : '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'}
          className="object-cover group-hover:scale-105 transition-transform duration-500 ease-in-out"
        />
      ) : (
        <div className="flex items-center justify-center h-full text-muted-foreground/20">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </div>
      )}

      {/* گرادینت پایین تصویر برای خوانایی بج‌ها و دکمه مشاهده */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-60 group-hover:opacity-80 transition-opacity duration-300 pointer-events-none"></div>

      {/* بج‌ها: بالا سمت راست */}
      <div className="absolute top-3 right-3 z-20 flex flex-col gap-2 items-end">
        {listing.is_featured && (
          <span className="flex items-center gap-1 glass-strong text-warning text-[10px] px-2.5 py-1 rounded-full font-medium border border-warning/20 shadow-sm">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
            ویژه
          </span>
        )}
        {listing.category_slug?.startsWith('imported-') && (
          <span className="flex items-center gap-1 glass-strong text-primary text-[10px] px-2.5 py-1 rounded-full font-medium border border-primary/20 shadow-sm">
            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
            </svg>
            وارداتی
          </span>
        )}
        {showStatus && <StatusBadge status={listing.status} />}
      </div>

      {!!listing.photo_count && (
        <span className="glass-strong pointer-events-none absolute bottom-3 left-3 z-20 inline-flex items-center gap-1 rounded-full border border-white/15 px-2 py-1 text-[9px] font-medium text-foreground/90">
          <Camera className="h-3 w-3" />
          {listing.photo_count.toLocaleString('fa-IR')} عکس
        </span>
      )}

      {/* تگ مشاهده جزئیات (ظاهر شدن در هاور) */}
      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
        <span className="glass-strong text-primary-foreground text-xs font-medium px-4 py-2 rounded-full border border-white/20 shadow-lg flex items-center gap-1.5">
          مشاهده جزئیات
          <svg className="h-3.5 w-3.5 -rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
        </span>
      </div>
    </>
  );

  const meta = (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-light">
      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 text-muted-foreground shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
        <circle cx="12" cy="10" r="3" />
      </svg>
      <span className="truncate">{listing.city_name || listing.province_name || 'نامشخص'}</span>
      <span className="w-1 h-1 rounded-full bg-border shrink-0"></span>
      <span className="shrink-0">{formatRelativeTime(listing.published_at)}</span>
      <span className="w-1 h-1 rounded-full bg-border shrink-0"></span>
      <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
        <Eye className="h-3.5 w-3.5" />
        {views.toLocaleString('fa-IR')}
      </span>
    </div>
  );

  /* Compact horizontal row: image right, details centre, price and actions left. */
  if (layout === 'list') {
    return (
      <div ref={tiltRef} className="glass-3d group">
        <div className="glass-3d__inner">
          <div className="glass-3d__spotlight"></div>
          <div className="glass-3d__content">
            <div className="flex flex-1 flex-col sm:flex-row">
              <Link
                href={`/listings/${listing.slug}`}
                className="bg-surface-2 relative aspect-[16/10] overflow-hidden sm:aspect-auto sm:h-auto sm:min-h-[230px] sm:w-[300px] sm:shrink-0"
                style={enableViewTransition ? { viewTransitionName: `listing-image-${listing.slug}` } : undefined}
              >
                {imageContent}
              </Link>

              <div className="flex min-w-0 flex-1 flex-col p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/listings/${listing.slug}`} className="min-w-0 flex-1 group/title">
                    <h3 className="line-clamp-2 text-base font-bold text-foreground transition-colors duration-300 group-hover/title:text-primary">
                      {listing.title}
                    </h3>
                  </Link>
                  {listing.category_name && (
                    <span className="hidden shrink-0 rounded-full border border-border-subtle bg-surface-2/60 px-2.5 py-1 text-[10px] text-muted-foreground sm:inline-flex">
                      {listing.category_name}
                    </span>
                  )}
                </div>

                <div className="mt-2">{meta}</div>

                <ListingSpecs listing={listing} max={4} className="mt-3" />

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-[10px] font-bold text-foreground">
                    {sellerInitial}
                  </span>
                  <span className="max-w-[170px] truncate font-semibold text-foreground">
                    {listing.seller_name || 'فروشنده'}
                  </span>
                  <span className="rounded-full border border-border-subtle bg-surface-2/50 px-2 py-0.5 text-[9px] text-muted-foreground">
                    {listing.is_dealer ? 'نمایشگاه' : 'شخصی'}
                  </span>
                  {listing.seller_verified && (
                    <span className="inline-flex items-center gap-1 text-[9px] font-medium text-success">
                      <ShieldCheck className="h-3 w-3" />
                      تأییدشده
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-dashed border-border-subtle pt-4 sm:mt-auto">
                  <div className="text-xl font-bold text-foreground tracking-tighter">
                    <PriceDisplay price={listing.price} priceType={listing.price_type} />
                  </div>
                  <div className="flex items-center gap-1">
                    <FavoriteButton listingId={listing.id} />
                    <CompareButton listing={listing} />
                    <ShareButton title={listing.title} url={`/listings/${listing.slug}`} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={tiltRef} className="glass-3d group">
      <div className="glass-3d__inner">
        <div className="glass-3d__spotlight"></div>
        <div className="glass-3d__content flex flex-col">
          {/* لینک کل کارت (فقط تصویر و متن) */}
          <Link href={`/listings/${listing.slug}`} className="flex flex-col flex-1">
            {/* بخش تصویر */}
            <div
              className="bg-surface-2 relative aspect-[4/3] overflow-hidden"
              style={enableViewTransition ? { viewTransitionName: `listing-image-${listing.slug}` } : undefined}
            >
              {imageContent}
            </div>

            {/* بخش محتوا */}
            <div className="p-5 flex flex-col flex-1">
              <h3 className="font-bold text-foreground line-clamp-2 mb-3 text-sm min-h-[2.5rem] group-hover:text-primary transition-colors duration-300">
                {listing.title}
              </h3>

              {meta}

              <ListingSpecs listing={listing} max={3} className="mt-3" />

              {/* نمایش قیمت - با mt-auto در پایین بخش متن قفل می‌شود */}
              <div className="mt-auto pt-4">
                <div className="text-lg font-bold text-foreground tracking-tighter">
                  <PriceDisplay price={listing.price} priceType={listing.price_type} />
                </div>
              </div>
            </div>
          </Link>

          {/* نوار ابزار پایین (اکشن‌ها) */}
          <div className="flex items-center justify-between p-3 border-t border-border-subtle bg-surface/20 backdrop-blur-sm">
            <div className="flex items-center gap-1">
              {showStatus && listing.status === 'draft' && <SubmitListingAction listingId={listing.id} />}
              <FavoriteButton listingId={listing.id} />
              <CompareButton listing={listing} />
              <ShareButton title={listing.title} url={`/listings/${listing.slug}`} />
            </div>

            {/* دسته‌بندی و اعتماد فروشنده در گوشه پایین */}
            <div className="flex items-center gap-2">
              {listing.seller_verified && (
                <span className="inline-flex items-center gap-1 text-[9px] font-medium text-success">
                  <ShieldCheck className="h-3 w-3" />
                  تأییدشده
                </span>
              )}
              {listing.category_name && (
                <span className="text-[10px] text-muted-foreground font-light uppercase tracking-wider pr-2">
                  {listing.category_name}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
