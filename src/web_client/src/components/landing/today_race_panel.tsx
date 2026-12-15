import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown } from 'koala-icons';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { article_summary } from '../../api/api_types';
import { TabsContent } from '@/components/ui/tabs';
import { use_today_all, use_today_finishers } from '../../hooks/use_social';
import { default_theme, read_saved_theme, theme_catalog, type theme_id } from '../../shared/themes';
import { ThemeTabs } from '../app/theme_tabs';
import { FinishersStack } from '../app/finishers_list';
import { ArticleThumb } from '../app/article_thumb';
import { use_next_race_countdown } from './landing_data';

function ArticleTile({ label, article, tone }: { label: string; article: article_summary; tone: 'start' | 'target' }) {
  return (
    <a
      href={`https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`}
      target="_blank"
      rel="noreferrer"
      className="group flex min-w-0 items-center gap-4 rounded-lg bg-background p-3 ring-1 ring-border outline-none transition-colors hover:ring-foreground/20 focus-visible:ring-2 focus-visible:ring-ring sm:p-4"
    >
      <ArticleThumb article={article} className="size-18 sm:size-20" letter_class="text-3xl" />
      <div className="min-w-0">
        <div className={cn('text-xs font-medium', tone === 'target' ? 'text-brand-text' : 'text-muted-foreground')}>{label}</div>
        <div className="mt-1 truncate font-heading text-xl font-medium leading-tight text-foreground sm:text-2xl">{article.display_title}</div>
        {article.description ? <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{article.description}</p> : null}
      </div>
    </a>
  );
}

/** Today's five real themed dailies: a theme switcher, start and target articles, the shortest known route and who has finished. */
export function TodayRacePanel() {
  const all = use_today_all();
  const [theme, set_theme] = useState<theme_id>(() => read_saved_theme() ?? default_theme);
  const finishers = use_today_finishers(theme);
  const countdown = use_next_race_countdown();
  const item = all.data?.items.find((entry) => entry.theme === theme);
  const shortest = item?.shortest_hops;
  const label = theme_catalog[theme].label;

  return (
    <div className="rounded-2xl bg-card p-2 ring-1 ring-border">
      <div className="flex items-center justify-between gap-4 px-3 pt-2 pb-3 text-sm">
        <span className="font-medium text-foreground">Today’s races</span>
        <span className="text-muted-foreground">
          New races in <span className="tabular-nums text-foreground">{countdown}</span>
        </span>
      </div>
      <ThemeTabs value={theme} on_change={(next) => (next === 'any' ? undefined : set_theme(next))} compact label="Today’s themed races" className="px-1 pb-3">
        <TabsContent value={theme} className="-mx-1">
          {item ? (
            <div className="flex flex-col">
              <ArticleTile label="Start" article={item.start} tone="start" />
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
              <ArticleTile label="Target" article={item.target} tone="target" />
            </div>
          ) : all.isLoading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-28 w-full rounded-lg" />
            </div>
          ) : (
            <p className="rounded-lg bg-background p-4 text-sm text-muted-foreground ring-1 ring-border">Today’s races are being prepared. Try again in a minute</p>
          )}
        </TabsContent>
      </ThemeTabs>
      <div className="flex min-h-12 items-center px-3 pt-3 pb-2">
        {finishers.data ? (
          finishers.data.items.length ? (
            <Link to={`/leaderboards?tab=today&theme=${theme}`} className="-m-1 rounded-sm p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <FinishersStack items={finishers.data.items} size="xs" max={6} />
            </Link>
          ) : (
            <span className="text-sm text-muted-foreground">Nobody has finished the {label.toLowerCase()} race yet</span>
          )
        ) : null}
      </div>
    </div>
  );
}
