'use client';

import { useState, useRef, useEffect } from 'react';
import { m, useMotionValue, useSpring, useScroll } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useAuthStore } from '@/store/authStore';
import { apiGet } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { ListingCarousel } from '@/components/listing/ListingCarousel';
import { ContentCard } from '@/components/content/ContentCard';
import { useContents } from '@/hooks/useContents';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import type { Category, Listing } from '@/types';
import { ICON_PATHS } from '@/lib/icons';
import { throttle } from '@/lib/utils';
import { SkeletonCard, SkeletonListings } from '@/components/common/Skeleton';
import { SlideUp, ScaleIn } from '@/components/common/MotionDiv.client';
import { EmptyState } from '@/components/common/EmptyState';
import { RotatingWord, HERO_WORDS } from '@/components/home/RotatingWord';
import { GlassPanel } from '@/components/home/GlassPanel';
import { CountUp } from '@/components/home/CountUp';
import { MagneticButton } from '@/components/home/MagneticButton';
import { SectionHeader } from '@/components/home/SectionHeader';
import { CategoryGrid } from '@/components/home/CategoryGrid';
import { AnimatedWords } from '@/components/home/AnimatedWords';
import { CatalogEntryCard } from '@/components/home/CatalogEntryCard';
import { StepCard } from '@/components/home/StepCard';
import { FeatureCard } from '@/components/home/FeatureCard';
import { FEATURES, STEPS, type PublicStats } from '@/components/home/homeData';
import { EASE } from '@/lib/motion';
import type { Content } from '@/types/content';

interface HomeClientProps {
  initialCategories: import('@/types').Category[];
  initialListings: import('@/types').Listing[];
  initialContents: Content[];
  initialStats: PublicStats;
}

const Icon = ({ d, className = 'w-5 h-5' }: { d: string; className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d={d} />
  </svg>
);

export default function HomeClient({ initialCategories, initialListings, initialContents, initialStats }: HomeClientProps) {
  const isAuthenticated = useAuthStore((s) => !!s.token);
  const STATS = [
    { value: initialStats.activeListings ?? 0, suffix: '+', label: 'آگهی فعال', icon: ICON_PATHS.doc },
    { value: initialStats.approvedDealers ?? 0, suffix: '+', label: 'نماینده رسمی', icon: ICON_PATHS.grid },
    { value: initialStats.totalProvinces ?? 0, suffix: '', label: 'استان تحت پوشش', icon: ICON_PATHS.chart },
    { value: 98, suffix: '%', label: 'رضایت کاربران', icon: ICON_PATHS.star },
  ];

  const SectionDivider = (
    <div className="relative z-10 py-12 flex items-center justify-center" aria-hidden>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-px h-12 bg-gradient-to-b from-transparent via-primary/40 to-transparent" />
      </div>
      <div className="relative flex items-center gap-3">
        <div className="w-20 sm:w-32 h-px bg-gradient-to-l from-border/40 via-border/20 to-transparent" />
        <div className="relative flex items-center justify-center">
          <div className="absolute w-5 h-5 rounded-full border border-primary/20 bg-primary/[0.04]" />
          <div className="w-1.5 h-1.5 rounded-full bg-primary/40" />
        </div>
        <div className="w-20 sm:w-32 h-px bg-gradient-to-r from-border/40 via-border/20 to-transparent" />
      </div>
    </div>
  );

  const [showAllTrigger, setShowAllTrigger] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  /* progress bar */
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 100, damping: 30, restDelta: 0.001 });

  /* cursor glow — a moved 600px element instead of repainting the viewport */
  const glowX = useMotionValue(0);
  const glowY = useMotionValue(0);

  useEffect(() => {
    const onScroll = throttle(() => setShowTop(window.scrollY > 800), 100);
    window.addEventListener('scroll', onScroll, { passive: true });
    if (reducedMotion) return () => window.removeEventListener('scroll', onScroll);

    const onMove = (e: MouseEvent) => {
      glowX.set(e.clientX);
      glowY.set(e.clientY);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMove);
    };
  }, [reducedMotion, glowX, glowY]);

  /* data */
  const { data: apiCategories, isLoading: catLoading, isError: catError } = useQuery({
    queryKey: queryKeys.categories.all,
    queryFn: () => apiGet<Category[]>('/categories'),
    staleTime: 300000,
    initialData: initialCategories.length > 0 ? initialCategories : undefined,
  });
  const categories = apiCategories ?? [];

  const { data: latest, isLoading: listLoading, isError: listError } = useQuery({
    queryKey: queryKeys.listings.latest,
    queryFn: () => apiGet<Listing[]>('/listings', { params: { sort: 'newest', per_page: 8 } }),
    initialData: initialListings.length > 0 ? initialListings : undefined,
  });

  const { data: allContent, isLoading: artLoading, isError: artError } = useContents(
    undefined,
    undefined,
    initialContents.length > 0 ? initialContents : undefined,
  );
  const homeArticles = (allContent ?? []).filter(c => c.contentType.slug === 'news');
  const homeGuides = (allContent ?? []).filter(c => ['guide', 'how_to', 'maintenance', 'glossary', 'tech_spec', 'buying_guide'].includes(c.contentType.slug));

  return (
    <div className="min-h-screen text-foreground selection:bg-primary/20 selection:text-foreground overflow-x-hidden relative flex flex-col">

      {/* scroll progress */}
      <m.div style={{ scaleX }} className="fixed top-0 inset-x-0 h-[3px] bg-gradient-to-l from-primary via-primary/80 to-primary origin-right z-50 shadow-[0_0_12px_var(--color-primary)]" />

      {/* cursor glow — a transformed 600px element, no full-viewport repaint */}
      {!reducedMotion && (
        <m.div
          aria-hidden="true"
          className="fixed -top-[300px] -left-[300px] z-0 w-[600px] h-[600px] rounded-full bg-primary/[0.07] blur-[100px] pointer-events-none will-change-transform"
          style={{ x: glowX, y: glowY }}
        />
      )}

      {/* ===== 1. HERO ===== */}
      <section ref={heroRef} className="relative z-10 min-h-[88vh] flex flex-col items-center justify-center pt-10 pb-24 px-4">

        <div className="relative max-w-5xl mx-auto text-center">
          <div className="animate-fade-in-up">
            <span className="inline-flex items-center gap-2 glass px-4 py-1.5 rounded-full text-xs text-muted-foreground mb-8 border border-border/60 hover:border-primary/30 transition-colors">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
              </span>
              نسل جدید پلتفرم‌های معامله خودرو و ماشین‌آلات
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-7xl lg:text-[5.5rem] font-bold tracking-tighter mb-6 leading-[1.05]">
            <AnimatedWords text="بازارگاه مدرن" className="text-gradient" />
            <br />
            <span className="animate-fade-in block md:inline max-w-full" style={{ animationDelay: '0.6s', animationFillMode: 'both' }}>
              <RotatingWord words={HERO_WORDS} />
            </span>
          </h1>

          <p className="animate-fade-in-up text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto mb-12 font-light leading-relaxed" style={{ animationDelay: '0.4s', animationFillMode: 'both' }}>
            خرید، فروش و اجاره انواع خودرو سواری، ماشین‌آلات سنگین، راهسازی و کشاورزی با بالاترین استانداردهای امنیتی و کاربری.
          </p>

          <div className="animate-fade-in-up flex flex-col sm:flex-row gap-4 justify-center items-center" style={{ animationDelay: '0.55s', animationFillMode: 'both' }}>
            <MagneticButton href="/dashboard/listings/new" variant="primary">
              <Icon d={ICON_PATHS.plus} className="w-4 h-4 transition-transform group-hover:rotate-90 duration-300" />
              ثبت آگهی رایگان
            </MagneticButton>
            <MagneticButton href="/search" variant="glass">
              <Icon d={ICON_PATHS.search} className="w-4 h-4" />
              کاوش در بازار
            </MagneticButton>
          </div>

          <div className="animate-fade-in-up" style={{ animationDelay: '0.7s', animationFillMode: 'both' }}>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link href="/listings" className="btn btn-primary btn-sm">
                <Icon d={ICON_PATHS.grid} className="w-4 h-4" /> همه آگهی‌ها
              </Link>
              {!isAuthenticated && (
                <Link href="/login" className="btn btn-glass btn-sm">
                  <Icon d={ICON_PATHS.user} className="w-4 h-4" /> ورود / ثبت‌نام
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* scroll hint */}
        <div className="animate-fade-in absolute bottom-8 left-1/2 -translate-x-1/2" style={{ animationDelay: '1.4s', animationFillMode: 'both' }}>
          <div className="w-6 h-10 rounded-full border-2 border-border flex items-start justify-center p-1.5" style={{ animation: 'scrollHint 1.8s ease-in-out infinite' }}>
            <div className="w-1 h-2 rounded-full bg-primary" />
          </div>
        </div>
      </section>

      {SectionDivider}

      {/* ===== 3. CATEGORIES ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        <SectionHeader eyebrow="Quick Access" title="دسته‌بندی‌های اصلی" cta={{ label: 'مشاهده تمام دسته‌ها', onClick: () => setShowAllTrigger(prev => prev + 1) }} />
        <CategoryGrid categories={categories} catLoading={catLoading} catError={catError} showAllTrigger={showAllTrigger} />
      </section>

      {/* ===== 4. CATALOG ENTRY CARDS (Floating) ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-10 w-full">
        <SlideUp rootMargin="-40px">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <CatalogEntryCard
              href="/catalog/tuning"
              title="قطعات تیونینگ"
              description="ارتقای عملکرد خودرو و موتورسیکلت؛ پیستون، اگزوز اسپرت، ریمپ ECU، زیربندی و بدنه"
              linkText="ورود به کاتالوگ"
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                  <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
                </svg>
              }
            />
            <CatalogEntryCard
              href="/catalog/accessory"
              title="اکسسوری و تزئینات خودرو"
              description="دکوراسیون داخلی، نورپردازی، محافظت بدنه و لوازم جانبی موتورسیکلت"
              linkText="ورود به کاتالوگ"
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                  <path d="M12 3l1.9 5.8a2 2 0 001.3 1.3L21 12l-5.8 1.9a2 2 0 00-1.3 1.3L12 21l-1.9-5.8a2 2 0 00-1.3-1.3L3 12l5.8-1.9a2 2 0 001.3-1.3L12 3z" />
                </svg>
              }
            />
            <CatalogEntryCard
              href="/parts"
              title="قطعات یدکی و ادوات"
              description="جستجوی قطعات اصلی، تأمینی، ادوات و مصرفی خودروها و ماشین‌آلات"
              linkText="ورود به فروشگاه"
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                </svg>
              }
            />
            <CatalogEntryCard
              href="/workshops"
              title="تعمیرکاران و تیونرها"
              description="معرفی تعمیرگاه‌ها و تیونرهای معتبر با آدرس، تخصص و خدمات"
              linkText="مشاهده تعمیرکاران"
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                  <path d="M12 15l3.5-3.5M20.3 18a10 10 0 10-16.6 0" />
                </svg>
              }
            />
            <CatalogEntryCard
              href="/insurance"
              title="بیمه خودرو و ماشین‌آلات"
              description="مقایسه و خرید آنلاین بیمه شخص ثالث، بدنه، موتور و ماشین‌آلات از معتبرترین شرکت‌های بیمه"
              linkText="خرید بیمه"
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              }
            />
          </div>
        </SlideUp>
      </section>

      {SectionDivider}

      {/* ===== 5. LATEST LISTINGS ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        <SectionHeader eyebrow="Real-Time Market" title="جدیدترین آگهی‌ها" cta={{ href: '/listings', label: 'مشاهده همه' }} />
        {listLoading ? (
          <SkeletonListings count={8} />
        ) : listError ? (
          <SlideUp rootMargin="-60px">
            <GlassPanel contentClassName="p-4 md:p-6">
              <EmptyState title="خطا در بارگذاری" description="امکان دریافت آگهی‌ها وجود ندارد. لطفاً بعداً تلاش کنید." icon="listing" />
            </GlassPanel>
          </SlideUp>
        ) : !latest || latest.length === 0 ? (
          <SlideUp rootMargin="-60px">
            <GlassPanel contentClassName="p-4 md:p-6">
              <EmptyState title="آگهیای یافت نشد" description="هنوز آگهی برای نمایش وجود ندارد." icon="listing" />
            </GlassPanel>
          </SlideUp>
        ) : (
          <SlideUp rootMargin="-60px">
            <ListingCarousel listings={latest} />
          </SlideUp>
        )}
      </section>

      {SectionDivider}

      {/* ===== 6. CONTENT ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        {/* ambient glows */}
        <div className="absolute top-32 -right-40 w-96 h-96 bg-primary/[0.04] rounded-full blur-[130px] pointer-events-none" />
        <div className="absolute bottom-24 -left-40 w-80 h-80 bg-emerald-500/[0.03] rounded-full blur-[110px] pointer-events-none" />

        <div className="relative z-10">
          <SectionHeader
            eyebrow="Knowledge Base"
            title="دانشنامه و اخبار بازار"
          />

          {artLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
            </div>
          ) : artError ? (
            <div className="col-span-4 text-center py-12">
              <p className="text-sm text-muted-foreground">خطا در بارگذاری مقالات</p>
            </div>
          ) : homeArticles.length === 0 && homeGuides.length === 0 ? (
            <div className="col-span-4">
              <EmptyState title="موردی یافت نشد" description="در حال حاضر مقاله‌ای منتشر نشده است." icon="default" />
            </div>
          ) : (
            <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-10">
              {/* vertical gradient divider */}
              <div className="hidden lg:block absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-gradient-to-b from-transparent via-primary/30 to-transparent pointer-events-none" aria-hidden />
              {homeArticles.length > 0 && (
                <div>
                  <Link href="/news" className="group inline-flex items-center gap-2.5 px-4 py-2 mb-5 rounded-xl border border-primary/25 bg-primary/[0.06] hover:bg-primary/15 font-bold text-foreground text-sm transition-all duration-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                    آخرین اخبار
                    <Icon d={ICON_PATHS.arrow} className="w-3.5 h-3.5 rotate-180 animate-arrow-nudge text-primary" />
                  </Link>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {homeArticles.slice(0, 2).map((article, i) => (
                      <SlideUp key={article.id} delay={i * 0.08} rootMargin="-40px">
                        <ContentCard content={article} accent="var(--color-primary)" />
                      </SlideUp>
                    ))}
                  </div>
                </div>
              )}
              {homeGuides.length > 0 && (
                <div>
                  <Link href="/encyclopedia" className="group inline-flex items-center gap-2.5 px-4 py-2 mb-5 rounded-xl border border-primary/25 bg-primary/[0.06] hover:bg-primary/15 font-bold text-foreground text-sm transition-all duration-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                    دانشنامه
                    <Icon d={ICON_PATHS.arrow} className="w-3.5 h-3.5 rotate-180 animate-arrow-nudge text-primary" />
                  </Link>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {homeGuides.slice(0, 2).map((guide, i) => (
                      <SlideUp key={guide.id} delay={i * 0.08} rootMargin="-40px">
                        <ContentCard content={guide} accent="var(--color-primary)" />
                      </SlideUp>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {SectionDivider}

      {/* ===== 7. HOW IT WORKS ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        <div className="text-center mb-14">
          <span className="inline-flex items-center gap-2 text-xs text-primary uppercase tracking-[0.2em] font-medium mb-3">
            <span className="w-6 h-px bg-primary/50" /> How It Works <span className="w-6 h-px bg-primary/50" />
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">فقط در ۳ مرحله ساده</h2>
        </div>
        <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-6">
          {STEPS.map((step, i) => (
            <SlideUp
              key={step.title}
              delay={i * 0.15}
              rootMargin="-60px"
            >
              <StepCard
                icon={<Icon d={step.icon} className="w-7 h-7" />}
                title={step.title}
                description={step.desc}
                index={i}
              />
            </SlideUp>
          ))}
        </div>
      </section>

      {/* ===== 8. BENTO FEATURES ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        <div className="text-center mb-12">
          <span className="inline-flex items-center gap-2 text-xs text-primary uppercase tracking-[0.2em] font-medium mb-3">
            <span className="w-6 h-px bg-primary/50" /> Why Choose Us <span className="w-6 h-px bg-primary/50" />
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">مزیت‌های رقابتی پلتفرم ما</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 auto-rows-fr">
          {FEATURES.map((feature, i) => (
            <SlideUp
              key={feature.title}
              delay={i * 0.1}
              rootMargin="-40px"
            >
              <FeatureCard
                icon={<Icon d={feature.icon} className="w-6 h-6" />}
                title={feature.title}
                description={feature.desc}
                index={i}
                size={feature.size}
                featured={i === 0}
              />
            </SlideUp>
          ))}
        </div>
      </section>

      {/* ===== 9. STATS ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        <SlideUp rootMargin="-60px" className="relative">
          <div className="absolute top-0 right-1/4 left-1/4 h-px origin-right bg-gradient-to-l from-transparent via-primary/60 to-transparent pointer-events-none z-[2] animate-scale-x-in" aria-hidden="true" />
          <GlassPanel>
            <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-x-reverse divide-border">
              {STATS.map((stat, i) => (
                <div key={i} className="flex flex-col items-center justify-center text-center p-8 md:p-10 hover:bg-surface/40 transition-colors">
                  <Icon d={stat.icon} className="w-6 h-6 text-primary mb-3" />
                  <span className="text-3xl md:text-4xl font-bold text-foreground tracking-tighter mb-1">
                    <CountUp value={stat.value} suffix={stat.suffix} />
                  </span>
                  <span className="text-xs text-muted-foreground uppercase tracking-widest">{stat.label}</span>
                </div>
              ))}
            </div>
          </GlassPanel>
        </SlideUp>
      </section>

      {SectionDivider}

      {/* ===== 10. CTA ===== */}
      <section className="relative z-10 max-w-7xl mx-auto px-4 py-20 w-full">
        <ScaleIn rootMargin="-60px">
          <GlassPanel contentClassName="relative p-12 md:p-20 text-center">
                {/* animated glow orb */}
                <m.div
                  aria-hidden="true"
                  animate={{ opacity: [0.5, 0.9, 0.5] }}
                  transition={{ duration: 5, repeat: Infinity, ease: EASE }}
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-[500px] h-[250px] bg-primary/15 rounded-full blur-[120px] will-change-opacity"
                />
                <div className="relative z-10 max-w-2xl mx-auto">
              <div className="mb-6 inline-flex items-center gap-2 glass px-4 py-1.5 rounded-full text-xs text-muted-foreground border border-border/60">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-60" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                </span>
                آماده شروع هستی؟
              </div>
              <h2 className="text-3xl md:text-5xl font-bold text-foreground mb-4 tracking-tight leading-tight">
                <span className="text-gradient">آینده معامله ماشین‌آلات،</span>
                <br />
                همین حالا آغاز شد.
              </h2>
              <p className="text-muted-foreground mb-10 leading-relaxed max-w-lg mx-auto">به شبکه‌ای از حرفه‌ای‌ترین خریداران و فروشندگان ایران بپیوندید و تجربه‌ای متفاوت از امنیت و سرعت داشته باشید.</p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <MagneticButton href="/dashboard/listings/new" variant="primary">
                  شروع کنید <Icon d={ICON_PATHS.arrow} className="w-4 h-4 rotate-180" />
                </MagneticButton>
                <MagneticButton href="/listings" variant="glass">
                  مرور آگهی‌ها
                </MagneticButton>
              </div>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
                {['ثبت آگهی رایگان', 'تأیید کارشناسی', 'پشتیبانی ۲۴/۷'].map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5">
                    <Icon d={ICON_PATHS.check} className="w-3.5 h-3.5 text-success" /> {t}
                  </span>
                ))}
               </div>
                </div>
          </GlassPanel>
         </ScaleIn>
       </section>

      {/* ===== BACK TO TOP ===== */}
      <button
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        className="fixed bottom-6 left-6 z-50 w-11 h-11 rounded-xl bg-surface border border-border text-foreground flex items-center justify-center hover:border-primary/50 hover:text-primary shadow-lg backdrop-blur-md transition-all duration-200"
        style={{ opacity: showTop ? 1 : 0, pointerEvents: showTop ? 'auto' : 'none', transform: showTop ? 'scale(1)' : 'scale(0.8) translateY(10px)' }}
        aria-label="بازگشت به بالا"
      >
        <Icon d={ICON_PATHS.chevronUp} className="w-5 h-5" />
      </button>
    </div>
  );
}
