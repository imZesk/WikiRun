import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { article_summary } from '../../api/api_types';

/** Logos, wordmarks and transparent cut-outs are shown whole; photos fill the square. */
export function should_contain(src: string, natural_width: number, natural_height: number): boolean {
  if (/\.(png|svg|gif)(\.png)?(\?|$)/i.test(src)) return true;
  if (!natural_width || !natural_height) return false;
  const ratio = natural_width / natural_height;
  return ratio > 1.35 || ratio < 0.74;
}

/** Square article thumbnail that never crops a logo off its sides. */
export function ArticleThumb({ article, className, letter_class }: { article: article_summary; className?: string; letter_class?: string }) {
  const [contain, set_contain] = useState(() => (article.thumbnail_url ? should_contain(article.thumbnail_url, 0, 0) : false));

  if (!article.thumbnail_url) {
    return (
      <div className={cn('grid shrink-0 place-items-center rounded-sm bg-muted font-heading font-medium text-muted-foreground', letter_class, className)}>
        {article.display_title.charAt(0)}
      </div>
    );
  }
  return (
    <div className={cn('shrink-0 overflow-hidden rounded-sm bg-muted ring-1 ring-inset ring-border', className)}>
      <img
        src={article.thumbnail_url}
        alt=""
        referrerPolicy="no-referrer"
        onLoad={(event) => {
          const image = event.currentTarget;
          set_contain(should_contain(image.src, image.naturalWidth, image.naturalHeight));
        }}
        className={cn('size-full', contain ? 'object-contain p-2' : 'object-cover')}
      />
    </div>
  );
}
