import type { Metadata } from 'next';
import { AssistantChat } from '@/components/ai/AssistantChat';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  title: 'دستیار هوشمند | Team Decision',
  description:
    'دستیار هوشمند بازارگاه با جستجوی واقعی در آگهیها، قطعات، تعمیرگاهها، مناقصات و دانشنامه، نتایج مرتبط را براساس دادههای واقعی به شما نشان میدهد.',
  alternates: { canonical: `${siteUrl}/ai` },
  openGraph: {
    title: 'دستیار هوشمند | Team Decision',
    description: 'با زبان طبیعی بپرسید؛ دستیار در کل بازارگاه جستجو میکند.',
    url: `${siteUrl}/ai`,
    locale: 'fa_IR',
    type: 'website',
  },
};

export default function AiPage() {
  return (
    <div className="relative mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-5xl flex-col px-4 pb-28 pt-8 md:pb-16">
      <AssistantChat />
    </div>
  );
}
