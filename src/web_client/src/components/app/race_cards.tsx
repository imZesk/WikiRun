import { ArrowRight } from 'koala-icons';
import { cn } from '@/lib/utils';
import { ArticleThumb } from './article_thumb';
import type { article_summary } from '../../api/api_types';

function ArticleCard({ label, article, tone }: { label: string; article: article_summary; tone: 'start' | 'target' }) {
  return (
    <article
      className={cn(
        'relative flex min-w-0 flex-1 gap-4 overflow-hidden rounded-md bg-card p-4 ring-1 ring-border',
      )}
    >
      <ArticleThumb article={article} className="size-20 sm:size-24" letter_class="text-4xl" />
      <div className="min-w-0">
        <div className={cn('eyebrow', tone === 'target' && 'text-brand-text')}>{label}</div>
        <h3 className="mt-1 font-heading font-medium text-2xl leading-tight text-foreground sm:text-[1.75rem]">{article.display_title}</h3>
        {article.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{article.description}</p> : null}
      </div>
    </article>
  );
}

/** Start → target, the two article cards of a race. */
export function RaceCards({ start, target, className }: { start: article_summary; target: article_summary; className?: string }) {
  return (
    <div className={cn('flex flex-col items-stretch gap-2 md:flex-row md:items-center md:gap-3', className)}>
      <ArticleCard label="Start" article={start} tone="start" />
      <div className="grid place-items-center text-muted-foreground" aria-hidden="true">
        <ArrowRight className="size-5 rotate-90 md:rotate-0" />
      </div>
      <ArticleCard label="Target" article={target} tone="target" />
    </div>
  );
}
