import type { ContentType } from '@/types/content';
import { contentTypeThemeColor, difficultyThemeColor } from '@/types/content';

export function ContentTypeBadge({ type }: { type: ContentType }) {
  const color = contentTypeThemeColor(type.slug);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold text-foreground"
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 26%, transparent)`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {type.label}
    </span>
  );
}

export function DifficultyBadge({ difficulty }: { difficulty: string | null }) {
  if (!difficulty) return null;
  const labels: Record<string, string> = { beginner: 'مبتدی', intermediate: 'متوسط', expert: 'پیشرفته' };
  const color = difficultyThemeColor(difficulty);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium text-foreground/80"
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 8%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 22%, transparent)`,
      }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {labels[difficulty] ?? difficulty}
    </span>
  );
}
