import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  BookType,
  Columns2,
  Cpu,
  FileText,
  HelpCircle,
  Newspaper,
  ShoppingCart,
  Star,
  Wrench,
} from 'lucide-react';

const TYPE_ICONS: Record<string, LucideIcon> = {
  news: Newspaper,
  guide: BookOpen,
  how_to: Wrench,
  maintenance: Wrench,
  glossary: BookType,
  tech_spec: Cpu,
  review: Star,
  comparison: Columns2,
  buying_guide: ShoppingCart,
  faq: HelpCircle,
};

export function ContentTypeIcon({
  slug,
  className,
}: {
  slug: string;
  className?: string;
}) {
  const Icon = TYPE_ICONS[slug] ?? FileText;
  return <Icon className={className} aria-hidden="true" />;
}
