import { Fragment } from 'react';
import { cn } from '@/lib/utils';

/** A route through Wikipedia as a chain of underlined article links: the visual signature of WikiRun. */
export function RouteTrail({ titles, className }: { titles: string[]; className?: string }) {
  return (
    <ol className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-1 text-base', className)} aria-label="Route">
      {titles.map((title, index) => (
        <Fragment key={`${index}:${title}`}>
          {index > 0 ? <li aria-hidden="true" className="text-muted-foreground">→</li> : null}
          <li>
            <a
              href={`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`}
              target="_blank"
              rel="noreferrer"
              className={cn(
                'text-brand-text underline decoration-brand/40 underline-offset-4 transition-colors hover:decoration-brand',
                index === titles.length - 1 && 'font-medium',
              )}
            >
              {title}
            </a>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
