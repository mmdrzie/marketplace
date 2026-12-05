'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Camera, Clock, Eye, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { PriceDisplay } from '@/components/common/PriceDisplay';
import { FavoriteButton } from '@/components/listing/FavoriteButton';
import { CompareButton } from '@/components/listing/CompareButton';
import { ListingSpecs } from '@/components/listing/ListingSpecs';
import { ShareButton } from '@/components/listing/ShareButton';
import { use3DTilt } from '@/hooks/use3DTilt';
import { cn, formatRelativeTime } from '@/lib/utils';
import type { Listing } from '@/types';

/**
 * The editorial first result on the search page. It uses the same 3D glass
 * language as the home cards and keeps the regular listing actions intact.
 */
export function FeaturedListingCard({ listing }: { listing: Listing }) {
  const tiltRef = use3DTilt({ maxTilt: 3, lerp: 0.05 });
  const href = `/listings/${listing.slug}`;

  return (
    <div ref={tiltRef} className="glass-3d group mb-5">
      <div className="glass-3d__inner">
        <div className="glass-3d__spotlight" aria-hidden="true" />
        <div className="glass-3d__content">
          <div className="grid md:grid-cols-[1.08fr_0.92fr]">
          <Link
            href={href}
            className="relative aspect-[4/3] min-h-[220px] overflow-hidden bg-surface-2 md:aspect-auto md:min-h-[310px]"
            style={{ viewTransitionName: `listing-image-${listing.slug}` }}
          >
            {listing.primary_image ? (
              <Image
                src={listing.primary_image}
                alt={listing.title}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 55vw"
                className="object-cover transition-transform duration-700 group-hover:scale-[1.035]"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground/25">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
              </div>
            )}
            <span className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-70" />
            <span className="glass-strong absolute start-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-primary/25 px-3 py-1.5 text-[10px] font-bold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              {listing.is_featured ? 'انتخاب سردبیر' : 'نتیجه برگزیده'}
            </span>
            {!!listing.photo_count && (
              <span className="glass-strong absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-1 text-[10px] font-medium text-foreground/90">
                <Camera className="h-3.5 w-3.5" />
                {listing.photo_count.toLocaleString('fa-IR')} عکس
              </span>
            )}
          </Link>

          <div className="flex min-w-0 flex-col justify-center p-5 md:p-7">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-primary/15" />
              {listing.is_featured ? 'پیشنهاد ویژه امروز' : 'پیشنهاد بازارگاه'}
            </div>

            <Link href={href} className="group/title">
              <h2 className="line-clamp-2 text-xl font-bold leading-[1.6] text-foreground transition-colors group-hover/title:text-primary md:text-2xl">
                {listing.title}
              </h2>
            </Link>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {listing.city_name || listing.province_name || 'نامشخص'}
              </span>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {formatRelativeTime(listing.published_at)}
              </span>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Eye className="h-3.5 w-3.5" />
                {(listing.views || 0).toLocaleString('fa-IR')} بازدید
              </span>
              {listing.category_name && (
                <>
                  <span className="h-1 w-1 rounded-full bg-border" />
                  <span>{listing.category_name}</span>
                </>
              )}
            </div>

            <ListingSpecs listing={listing} max={3} className="mt-3" />

            <div className="mt-4 flex items-center gap-2.5 border-t border-dashed border-border-subtle pt-4">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-2 text-xs font-bold text-foreground">
                {(listing.seller_name || 'ف').trim().charAt(0)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[11px] font-semibold text-foreground">
                  {listing.seller_name || 'فروشنده'}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-muted-foreground">
                  <span>{listing.seller_verified ? 'فروشنده تأییدشده' : listing.is_dealer ? 'نمایشگاه' : 'فروشنده شخصی'}</span>
                  {listing.seller_verified && <ShieldCheck className="h-3 w-3 text-success" />}
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
              <div className={cn('text-xl font-bold tracking-tight text-foreground md:text-2xl')}>
                <PriceDisplay price={listing.price} priceType={listing.price_type} />
              </div>
              <div className="flex items-center gap-2">
                <FavoriteButton listingId={listing.id} size="sm" className="h-9 w-9 rounded-full" />
                <CompareButton listing={listing} size="sm" />
                <ShareButton title={listing.title} url={href} className="h-9 rounded-full px-3" />
              </div>
            </div>

            <Link href={href} className="mt-4 block" aria-label={`مشاهده آگهی ${listing.title}`}>
              {/* The global `.glass-3d a` reset strips button backgrounds from links. */}
              <span className="btn btn-primary w-full rounded-xl">
                مشاهده آگهی
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 12H5M11 6l-6 6 6 6" />
                </svg>
              </span>
            </Link>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
