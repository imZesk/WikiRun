import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Clock, CursorClick, Lightbulb, Shuffle, Target, Trophy } from 'koala-icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer, PageHeader, PageHeaderActions, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { api_client, api_error, error_message } from '../api/api_client';
import type { attempt_mode } from '../api/api_types';
import { RaceCards } from '../components/app/race_cards';
import { RetroWindow } from '../components/app/retro_window';
import { use_auth } from '../hooks/use_auth';
import { take_reward_snapshot } from '../hooks/use_rewards';
import { use_today_all, use_today_challenge, use_today_finishers } from '../hooks/use_social';
import { TabsContent } from '@/components/ui/tabs';
import { ThemeBadge } from '../components/app/race_badges';
import { ThemeTabs } from '../components/app/theme_tabs';
import { default_theme, is_theme_id, read_saved_theme, resolve_theme, save_theme, theme_catalog, type theme_id } from '../shared/themes';
import { FinishersStack } from '../components/app/finishers_list';
import { format_long_date } from '../shared/format_utils';
import { save_baseline } from '../shared/reward_diff';
import { use_document_title } from '../hooks/use_document_title';

function Rule({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-muted text-muted-foreground">{icon}</span>
      <div>
        <div className="text-sm font-medium text-foreground">{title}</div>
        <div className="text-sm text-muted-foreground">{text}</div>
      </div>
    </div>
  );
}

function RaceRules({ mode }: { mode: attempt_mode }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Rule icon={<CursorClick />} title="Click real links" text="Only links inside the article body count. No search, no back button." />
      <Rule icon={<Clock />} title="Five minutes" text="The clock starts when you press Start and keeps running." />
      <Rule icon={<Target />} title="Score" text="1000 − 50 per click − 1 per second. Fewer clicks beat speed." />
      <Rule
        icon={<Lightbulb />}
        title={mode === 'daily' ? 'One shot' : 'Hints allowed'}
        text={mode === 'daily' ? 'One ranked attempt per theme per UTC day, same race for everyone.' : 'Unranked. Ask for a hint when you are stuck.'}
      />
    </div>
  );
}

export function PlayPage() {
  const { mode: raw_mode } = useParams();
  const [search, set_search] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const user = use_auth();
  const mode: attempt_mode | null = raw_mode === 'daily' || raw_mode === 'practice' ? raw_mode : null;
  const attempt_id = search.get('attempt_id');
  const raw_theme = search.get('theme');
  // Daily: ?theme= or the last chosen theme. Practice: any theme unless one is asked for.
  const daily_theme: theme_id = resolve_theme(raw_theme, read_saved_theme());
  const practice_theme: theme_id | 'any' = is_theme_id(raw_theme) ? raw_theme : 'any';
  const theme: theme_id | 'any' = mode === 'practice' ? practice_theme : daily_theme;
  const today = use_today_challenge(daily_theme);
  const done_themes = use_done_themes();
  const [starting, set_starting] = useState(false);
  use_document_title(mode === 'practice' ? 'Practice race' : `Daily race · ${theme_catalog[daily_theme].label}`);

  const set_theme = (next: theme_id | 'any'): void => {
    if (mode === 'daily' && next !== 'any') save_theme(next);
    set_search(next === 'any' ? {} : { theme: next }, { replace: true, preventScrollReset: true });
  };

  // An unfinished attempt of this mode and theme (e.g. after a reload or a second tab).
  const history = useQuery({
    queryKey: ['me', 'attempts', user?.user_id, 'play'],
    queryFn: api_client.get_my_attempts,
    enabled: Boolean(user) && !attempt_id,
  });
  const today_date = today.data?.utc_date;
  const same_theme = (item_theme: string | undefined) => (item_theme ?? default_theme) === daily_theme;
  const open_attempt = history.data?.items.find(
    (item) => item.status === 'active' && item.mode === mode && (mode === 'practice' || (item.utc_date === today_date && same_theme(item.theme))),
  );
  const finished_daily =
    mode === 'daily'
      ? history.data?.items.find((item) => item.mode === 'daily' && item.utc_date === today_date && same_theme(item.theme) && item.status !== 'active')
      : undefined;

  const start = async (): Promise<void> => {
    if (!mode || !user) return;
    set_starting(true);
    try {
      const baseline = await Promise.race([
        take_reward_snapshot(user.nickname).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      const state = await api_client.create_attempt(mode, theme === 'any' ? undefined : theme);
      if (baseline) save_baseline(state.attempt_id, baseline);
      void client.invalidateQueries({ queryKey: ['today_challenge'] });
      set_search(theme === 'any' ? { attempt_id: state.attempt_id } : { attempt_id: state.attempt_id, theme }, { replace: true });
    } catch (cause) {
      if (cause instanceof api_error && cause.status_code === 409) {
        toast.info(`You have already run today’s ${theme_catalog[daily_theme].label.toLowerCase()} race. Try another theme or a practice race`);
        void history.refetch();
      } else {
        toast.error(error_message(cause));
      }
    } finally {
      set_starting(false);
    }
  };

  if (!mode && !attempt_id) {
    return (
      <LayoutContainer width="narrow">
        <EmptyState>
          <EmptyStateTitle><h1>Unknown race</h1></EmptyStateTitle>
          <EmptyStateDescription>Races are either one of the dailies or a practice run</EmptyStateDescription>
          <EmptyStateActions>
            <Button asChild><Link to="/play/daily">Today’s races</Link></Button>
          </EmptyStateActions>
        </EmptyState>
      </LayoutContainer>
    );
  }

  if (attempt_id) {
    return (
      <LayoutContainer width="full" gap={4}>
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderHeading>
              {mode === 'practice' ? 'Practice race' : 'Daily race'}
            </PageHeaderHeading>
            <PageHeaderDescription>Click the links inside the article to reach the target. The window below is the classic WikiRun.</PageHeaderDescription>
          </PageHeaderContent>
          <PageHeaderActions>
            {mode === 'daily' ? <DailyFinishersStack theme={daily_theme} /> : null}
            <AttemptThemeBadge attempt_id={attempt_id} fallback={theme === 'any' ? null : theme} show_general={mode === 'daily'} />
            <Badge variant={mode === 'practice' ? 'default' : 'teal'} appearance="modern" size="lg">{mode === 'practice' ? <Shuffle /> : <Trophy />} {mode === 'practice' ? 'Unranked' : 'Ranked'}</Badge>
          </PageHeaderActions>
        </PageHeader>
        <RetroWindow
          attempt_id={attempt_id}
          className="h-[calc(100dvh-13rem)] min-h-[34rem]"
          on_finished={(id) => {
            void client.invalidateQueries({ queryKey: ['me'] });
            void client.invalidateQueries({ queryKey: ['today_challenge'] });
            void client.invalidateQueries({ queryKey: ['leaderboards'] });
            void client.invalidateQueries({ queryKey: ['profile'] });
            navigate(`/result/${encodeURIComponent(id)}`, { replace: true });
          }}
          on_navigate={(path) => navigate(path)}
        />
      </LayoutContainer>
    );
  }

  const daily_label = theme_catalog[daily_theme].label;
  return (
    <LayoutContainer width="default" gap={8}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>{mode === 'daily' ? 'Today’s races' : 'Practice race'}</PageHeaderHeading>
          <PageHeaderDescription>
            {mode === 'daily'
              ? today.data
                ? `${format_long_date(today.data.utc_date)} (UTC) · five themed races, the same for every runner`
                : 'Five themed races, the same for every runner today (UTC)'
              : 'A random verified pair of articles, from any theme or the one you pick. Unranked, with hints.'}
          </PageHeaderDescription>
        </PageHeaderContent>
        {mode === 'daily' ? (
          <PageHeaderActions>
            <Button variant="outline" asChild><Link to="/play/practice"><Shuffle /> Practice instead</Link></Button>
          </PageHeaderActions>
        ) : null}
      </PageHeader>

      {mode === 'daily' ? (
        <ThemeTabs value={daily_theme} on_change={set_theme} label="Today’s themed races" done={done_themes}>
          <TabsContent value={daily_theme} className="flex flex-col gap-4 pt-5">
            <p className="text-sm text-muted-foreground">{theme_catalog[daily_theme].description}</p>
            {today.isLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : today.data ? (
              <RaceCards start={today.data.start} target={today.data.target} />
            ) : (
              <p className="text-sm text-destructive">{error_message(today.error)}</p>
            )}
          </TabsContent>
        </ThemeTabs>
      ) : (
        <ThemeTabs value={practice_theme} on_change={set_theme} any_label="Any theme" label="Practice theme">
          <TabsContent value={practice_theme} className="pt-5">
            <Card>
              <CardContent className="flex flex-col gap-1 py-6 text-center">
                <div className="font-heading font-semibold tracking-tight text-3xl text-foreground">? <span className="text-muted-foreground">→</span> ?</div>
                <p className="text-sm text-muted-foreground">
                  {practice_theme === 'any'
                    ? 'You will see the start and the target when the window opens'
                    : `A ${theme_catalog[practice_theme].label.toLowerCase()} pair. You will see it when the window opens`}
                </p>
              </CardContent>
            </Card>
          </TabsContent>
        </ThemeTabs>
      )}

      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        {open_attempt ? (
          <Button size="lg" onClick={() => set_search({ attempt_id: open_attempt.attempt_id, ...(open_attempt.theme ? { theme: open_attempt.theme } : {}) }, { replace: true })}>
            Resume your race <ArrowRight />
          </Button>
        ) : finished_daily ? (
          <>
            <Button size="lg" asChild>
              <Link to={`/result/${encodeURIComponent(finished_daily.attempt_id)}`}>See your result</Link>
            </Button>
            <span className="text-sm text-muted-foreground">You have run today’s {daily_label.toLowerCase()} race. Pick another theme, or come back at 00:00 UTC</span>
          </>
        ) : (
          <>
            <Button size="lg" loading={starting} onClick={() => void start()} disabled={mode === 'daily' && !today.data}>
              {mode === 'daily' ? 'Start today’s race' : 'Start a practice race'} <ArrowRight />
            </Button>
            <span className="text-sm text-muted-foreground">The 5-minute clock starts right away</span>
          </>
        )}
      </div>

      <RaceRules mode={mode ?? 'daily'} />
    </LayoutContainer>
  );
}

/** Themes of today's dailies the viewer has already finished (quiet checks on the tabs). */
function use_done_themes(): Set<string> {
  const all = use_today_all();
  return new Set((all.data?.items ?? []).filter((item) => item.my_status && item.my_status !== 'active').map((item) => item.theme));
}

/** The theme of the running attempt, as the server reports it (falls back to the URL while loading). */
function AttemptThemeBadge({ attempt_id, fallback, show_general }: { attempt_id: string; fallback: theme_id | null; show_general: boolean }) {
  const attempt = useQuery({ queryKey: ['attempt', attempt_id, 'meta'], queryFn: () => api_client.get_attempt(attempt_id), staleTime: Infinity });
  const theme = attempt.data?.theme ?? fallback;
  if (!theme) return null;
  if (!show_general && theme === default_theme && !fallback) return null;
  return <ThemeBadge theme={theme} label={attempt.data?.theme_label} size="lg" />;
}

function DailyFinishersStack({ theme }: { theme: theme_id }) {
  const finishers = use_today_finishers(theme);
  if (!finishers.data?.items.length) return null;
  return <FinishersStack items={finishers.data.items} size="sm" max={5} className="hidden md:flex" />;
}
