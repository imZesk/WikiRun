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
import { use_today_challenge, use_today_finishers } from '../hooks/use_social';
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
        text={mode === 'daily' ? 'One ranked attempt per UTC day, same race for everyone.' : 'Unranked. Ask for a hint when you are stuck.'}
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
  const today = use_today_challenge();
  const [starting, set_starting] = useState(false);
  use_document_title(mode === 'practice' ? 'Practice race' : 'Daily race');

  // An unfinished attempt of this mode (e.g. after a reload or a second tab).
  const history = useQuery({
    queryKey: ['me', 'attempts', user?.user_id, 'play'],
    queryFn: api_client.get_my_attempts,
    enabled: Boolean(user) && !attempt_id,
  });
  const today_date = today.data?.utc_date;
  const open_attempt = history.data?.items.find((item) => item.status === 'active' && item.mode === mode && (mode === 'practice' || item.utc_date === today_date));
  const finished_daily = mode === 'daily' ? history.data?.items.find((item) => item.mode === 'daily' && item.utc_date === today_date && item.status !== 'active') : undefined;

  const start = async (): Promise<void> => {
    if (!mode || !user) return;
    set_starting(true);
    try {
      const baseline = await Promise.race([
        take_reward_snapshot(user.nickname).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      const state = await api_client.create_attempt(mode);
      if (baseline) save_baseline(state.attempt_id, baseline);
      void client.invalidateQueries({ queryKey: ['today_challenge'] });
      set_search({ attempt_id: state.attempt_id }, { replace: true });
    } catch (cause) {
      if (cause instanceof api_error && cause.status_code === 409) {
        toast.info('You have already run today’s race. Try a practice race, or come back tomorrow (UTC).');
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
          <EmptyStateTitle>Unknown race</EmptyStateTitle>
          <EmptyStateDescription>Races are either the daily or a practice run.</EmptyStateDescription>
          <EmptyStateActions>
            <Button asChild><Link to="/play/daily">Today’s race</Link></Button>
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
            {mode === 'daily' ? <DailyFinishersStack /> : null}
            <Badge variant={mode === 'practice' ? 'default' : 'teal'} appearance="modern" size="lg">{mode === 'practice' ? <Shuffle /> : <Trophy />} {mode === 'practice' ? 'Unranked' : 'Ranked'}</Badge>
          </PageHeaderActions>
        </PageHeader>
        <RetroWindow
          attempt_id={attempt_id}
          className="h-[calc(100dvh-13rem)] min-h-[34rem]"
          on_finished={(id) => {
            void client.invalidateQueries({ queryKey: ['me'] });
            void client.invalidateQueries({ queryKey: ['today_challenge'] });
            navigate(`/result/${encodeURIComponent(id)}`, { replace: true });
          }}
          on_navigate={(path) => navigate(path)}
        />
      </LayoutContainer>
    );
  }

  return (
    <LayoutContainer width="default" gap={8}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>{mode === 'daily' ? 'Today’s race' : 'Practice race'}</PageHeaderHeading>
          <PageHeaderDescription>
            {mode === 'daily'
              ? today.data
                ? `${format_long_date(today.data.utc_date)} (UTC) · the same race for every runner`
                : 'The same race for every runner today (UTC)'
              : 'A random verified pair of articles. Unranked, with hints.'}
          </PageHeaderDescription>
        </PageHeaderContent>
        {mode === 'daily' ? (
          <PageHeaderActions>
            <Button variant="outline" asChild><Link to="/play/practice"><Shuffle /> Practice instead</Link></Button>
          </PageHeaderActions>
        ) : null}
      </PageHeader>

      {mode === 'daily' ? (
        today.isLoading ? (
          <Skeleton className="h-36 w-full" />
        ) : today.data ? (
          <RaceCards start={today.data.start} target={today.data.target} />
        ) : (
          <p className="text-sm text-destructive">{error_message(today.error)}</p>
        )
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-1 py-6 text-center">
            <div className="font-heading font-semibold tracking-tight text-3xl text-foreground">? <span className="text-muted-foreground">→</span> ?</div>
            <p className="text-sm text-muted-foreground">You will see the start and the target when the window opens.</p>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        {open_attempt ? (
          <Button size="lg" onClick={() => set_search({ attempt_id: open_attempt.attempt_id }, { replace: true })}>
            Resume your race <ArrowRight />
          </Button>
        ) : finished_daily ? (
          <>
            <Button size="lg" asChild>
              <Link to={`/result/${encodeURIComponent(finished_daily.attempt_id)}`}>See your result</Link>
            </Button>
            <span className="text-sm text-muted-foreground">You have run today’s race. A new one starts at 00:00 UTC.</span>
          </>
        ) : (
          <>
            <Button size="lg" loading={starting} onClick={() => void start()} disabled={mode === 'daily' && !today.data}>
              {mode === 'daily' ? 'Start today’s race' : 'Start a practice race'} <ArrowRight />
            </Button>
            <span className="text-sm text-muted-foreground">The 5-minute clock starts right away.</span>
          </>
        )}
      </div>

      <RaceRules mode={mode ?? 'daily'} />
    </LayoutContainer>
  );
}

function DailyFinishersStack() {
  const finishers = use_today_finishers();
  if (!finishers.data?.items.length) return null;
  return <FinishersStack items={finishers.data.items} size="sm" max={5} className="hidden md:flex" />;
}
