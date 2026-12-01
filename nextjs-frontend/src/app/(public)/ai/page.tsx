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
    <div className="relative mx-auto flex h-[calc(100dvh-11rem)] w-full max-w-[1600px] flex-col px-3 pt-3 sm:px-5 lg:h-[calc(100dvh-5rem)] lg:pb-4 lg:pt-4">
      <AssistantChat />
    </div>
  );
}
