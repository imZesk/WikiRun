import { Link } from 'react-router';
import { ArrowDown } from 'koala-icons';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { article_summary } from '../../api/api_types';
import { use_today_challenge, use_today_finishers } from '../../hooks/use_social';
import { FinishersStack } from '../app/finishers_list';
import { use_next_race_countdown } from './landing_data';

function ArticleTile({ label, article, tone }: { label: string; article: article_summary; tone: 'start' | 'target' }) {
  return (
    <a
      href={`https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`}
      target="_blank"
      rel="noreferrer"
      className="group flex min-w-0 items-center gap-4 rounded-lg bg-background p-3 ring-1 ring-border outline-none transition-colors hover:ring-foreground/20 focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
    >
      {article.thumbnail_url ? (
        <img
          src={article.thumbnail_url}
          alt=""
          referrerPolicy="no-referrer"
          className="size-18 shrink-0 rounded-sm bg-muted object-cover sm:size-20"
        />
      ) : (
        <div className="grid size-18 shrink-0 place-items-center rounded-sm bg-muted font-heading text-3xl font-medium text-muted-foreground sm:size-20">
          {article.display_title.charAt(0)}
        </div>
      )}
      <div className="min-w-0">
        <div className={cn('text-xs font-medium', tone === 'target' ? 'text-brand' : 'text-muted-foreground')}>{label}</div>
        <div className="mt-1 truncate font-heading text-xl font-medium leading-tight text-foreground sm:text-2xl">{article.display_title}</div>
        {article.description ? <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{article.description}</p> : null}
      </div>
    </a>
  );
}

/** Today's real daily: start and target articles, the shortest known route, the clock and who has finished. */
export function TodayRacePanel() {
  const today = use_today_challenge();
  const finishers = use_today_finishers();
  const countdown = use_next_race_countdown();
  const shortest = (today.data as { shortest_hops?: number | null } | undefined)?.shortest_hops;

  return (
    <div className="rounded-2xl bg-card p-2 ring-1 ring-border">
      <div className="flex items-center justify-between gap-4 px-3 pt-2 pb-3 text-sm">
        <span className="font-medium text-foreground">Today’s race</span>
        <span className="text-muted-foreground">
          New race in <span className="tabular-nums text-foreground">{countdown}</span>
        </span>
      </div>
      {today.data ? (
        <div className="flex flex-col">
          <ArticleTile label="Start" article={today.data.start} tone="start" />
          <div className="flex items-center gap-4 px-3 py-3 text-sm text-muted-foreground sm:px-4">
            <span className="flex w-18 shrink-0 justify-center sm:w-20" aria-hidden="true">
              <ArrowDown className="size-4" />
            </span>
            <span>
              {shortest ? (
                <>
                  Shortest known route <span className="tabular-nums text-foreground">{shortest} {shortest === 1 ? 'click' : 'clicks'}</span>
                </>
              ) : (
                'Only the links inside the article'
              )}
            </span>
          </div>
          <ArticleTile label="Target" article={today.data.target} tone="target" />
        </div>
      ) : today.isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-28 w-full rounded-lg" />
          <Skeleton className="h-28 w-full rounded-lg" />
        </div>
      ) : (
        <p className="rounded-lg bg-background p-4 text-sm text-muted-foreground ring-1 ring-border">Today’s race is being prepared. Try again in a minute</p>
      )}
      <div className="flex min-h-12 items-center px-3 pt-3 pb-2">
        {finishers.data ? (
          finishers.data.items.length ? (
            <Link to="/leaderboards?tab=today" className="-m-1 rounded-sm p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <FinishersStack items={finishers.data.items} size="xs" max={6} />
            </Link>
          ) : (
            <span className="text-sm text-muted-foreground">Nobody has finished today’s race yet</span>
          )
        ) : null}
      </div>
    </div>
  );
}
