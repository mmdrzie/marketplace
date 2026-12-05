export interface TocItem {
  id: string;
  text: string;
  level: number;
}

function stripTags(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyHeading(value: string, fallback: string): string {
  const slug = value
    .toLocaleLowerCase('fa')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

  return slug || fallback;
}

/**
 * Adds stable ids to h2/h3/h4 elements so the table of contents can link to them.
 * Returns both the rewritten HTML and the extracted table of contents.
 */
export function prepareArticleHtml(html: string): { html: string; toc: TocItem[] } {
  if (!html) return { html: '', toc: [] };

  const toc: TocItem[] = [];
  const usedIds = new Set<string>();
  let headingIndex = 0;

  const withIds = html.replace(
    /<h([2-4])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (match, levelValue: string, attrs: string, inner: string) => {
      const level = Number.parseInt(levelValue, 10);
      const text = stripTags(inner);
      if (!text) return match;

      headingIndex += 1;
      const baseId = slugifyHeading(text, `section-${headingIndex}`);
      let id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(id);

      const attrsWithoutId = attrs.replace(/\sid=("[^"]*"|'[^']*')/gi, '');
      toc.push({ id, text, level });

      return `<h${level}${attrsWithoutId} id="${id}">${inner}</h${level}>`;
    },
  );

  return { html: withIds, toc };
}
