import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Shuffle, UsersThree } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { ActivityList } from '../components/app/activity_list';
import { FinishersList, FinishersStack } from '../components/app/finishers_list';
import { MissionsList } from '../components/app/missions_list';
import { RaceCards } from '../components/app/race_cards';
import { RouteTrail } from '../components/app/route_trail';
import { api_client } from '../api/api_client';
import { StreakDisplay, streak_state_of } from '../components/app/streak_display';
import { use_auth } from '../hooks/use_auth';
import { use_document_title } from '../hooks/use_document_title';
import { use_feed, use_missions, use_my_profile, use_streak_leaders, use_today_challenge, use_today_finishers } from '../hooks/use_social';
import { format_long_date } from '../shared/format_utils';
import { live_streak } from '../shared/social_format';
import { PlayerAvatar } from '../components/app/player_avatar';
import { PlayerName } from '../components/app/player_name';

function until_next_utc_day(now: number): string {
  const next = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
  const total = Math.max(0, Math.floor((next - now) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

function NextRaceClock() {
  const [now, set_now] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => set_now(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="tabular-nums">{until_next_utc_day(now)}</span>;
}

function TodayHero() {
  const user = use_auth();
  const today = use_today_challenge();
  const played = today.data?.already_played;
  return (
    <section className="relative overflow-hidden rounded-xl bg-card p-5 ring-1 ring-border sm:p-8">
      <div className="relative flex h-full flex-col gap-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="eyebrow text-brand">Today’s race · {today.data ? format_long_date(today.data.utc_date) : '…'}</div>
          </div>
          <h1 className="max-w-2xl font-heading text-4xl font-medium leading-[1.05] tracking-tight text-foreground sm:text-5xl">
            Get from one article to another using only the links inside
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <span>New race in <NextRaceClock /></span>
            <HeroFinishers />
          </div>
        </div>
        {today.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : today.data ? (
          <RaceCards start={today.data.start} target={today.data.target} />
        ) : (
          <p className="text-sm text-muted-foreground">Today’s race is being prepared. Try again in a minute.</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {played ? (
            <>
              <Button size="lg" variant="outline" asChild><Link to="/leaderboards?tab=today">See today’s leaderboard</Link></Button>
              <Button size="lg" variant="ghost" asChild>
                <Link to="/play/practice"><Shuffle /> Practice</Link>
              </Button>
            </>
          ) : (
            <>
              <Button size="lg" asChild>
                <Link to={user ? '/play/daily' : '/register'}>
                  {user ? 'Start today’s race' : 'Sign up and race'} <ArrowRight />
                </Link>
              </Button>
              <Button size="lg" variant="ghost" asChild>
                <Link to="/play/practice"><Shuffle /> Practice</Link>
              </Button>
            </>
          )}
        </div>
        {played && user ? <TodayRouteTrail /> : null}
      </div>
    </section>
  );
}

/** Your route through today's daily, drawn as a chain of article links (the WikiRun signature). */
function TodayRouteTrail() {
  const today = use_today_challenge();
  const history = useQuery({ queryKey: ['me', 'attempts'], queryFn: api_client.get_my_attempts });
  const attempt = history.data?.items.find((item) => item.mode === 'daily' && item.utc_date === today.data?.utc_date && item.status !== 'active');
  const result = useQuery({
    queryKey: ['result', attempt?.attempt_id],
    queryFn: () => api_client.get_result(attempt!.attempt_id),
    enabled: Boolean(attempt),
  });
  if (!attempt || !result.data) return null;
  const data = result.data;
  return (
    <div className="mt-auto flex flex-col gap-2 border-t border-border pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">
          Your route today · <span className="tabular-nums text-foreground">{data.hops} {data.hops === 1 ? 'click' : 'clicks'}</span>
          {data.status === 'won' ? <> · <span className="tabular-nums text-foreground">{data.score} pts</span></> : null}
        </span>
        <Link to={`/replay/${encodeURIComponent(data.attempt_id)}`} className="text-sm text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground">Watch replay</Link>
      </div>
      <RouteTrail titles={data.route.map((step) => step.display_title || step.title)} />
    </div>
  );
}

function HeroFinishers() {
  const finishers = use_today_finishers();
  if (!finishers.data) return null;
  return (
    <Link to="/leaderboards?tab=today" className="rounded-pill outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <FinishersStack items={finishers.data.items} size="xs" max={5} />
    </Link>
  );
}

function StreakCard() {
  const profile = use_my_profile();
  if (profile.isLoading) return <Skeleton className="h-40 w-full" />;
  if (!profile.data) return null;
  const stats = profile.data.stats;
  const state = streak_state_of(stats.current_daily_streak, stats.last_daily_date);
  const live = live_streak(stats.current_daily_streak, stats.last_daily_date);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your streak</CardTitle>
        <CardDescription>
          {state === 'at_risk' ? 'Play today’s daily to keep it alive' : state === 'done_today' ? 'Safe until tomorrow, 00:00 UTC' : 'Finish a daily to start a streak'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-end justify-between gap-4">
        <StreakDisplay size="lg" current={stats.current_daily_streak} last_daily_date={stats.last_daily_date} />
        <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-right text-xs text-muted-foreground">
          <dt>Best</dt>
          <dd className="font-semibold tabular-nums text-foreground">{stats.longest_daily_streak}</dd>
          <dt>Dailies</dt>
          <dd className="font-semibold tabular-nums text-foreground">{stats.daily_played}</dd>
          <dt>Days to {live < 7 ? 7 : live < 30 ? 30 : 100}</dt>
          <dd className="font-semibold tabular-nums text-foreground">{Math.max(0, (live < 7 ? 7 : live < 30 ? 30 : 100) - live)}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}

function MissionsCard() {
  const missions = use_missions();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Missions</CardTitle>
        <CardDescription>New ones every day at 00:00 UTC</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild><Link to="/missions">All</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {missions.isLoading ? <Skeleton className="h-28 w-full" /> : <MissionsList items={missions.data?.items ?? []} compact />}
      </CardContent>
    </Card>
  );
}

function FinishersCard() {
  const finishers = use_today_finishers();
  const items = finishers.data?.items ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Today’s finishers</CardTitle>
        <CardDescription>{items.length ? `${items.length} runners have completed today’s daily` : 'Nobody has finished yet. Be the first.'}</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild><Link to="/leaderboards?tab=today">All</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {finishers.isLoading ? <Skeleton className="h-48 w-full" /> : <FinishersList items={items} limit={8} />}
      </CardContent>
    </Card>
  );
}

function FriendsCard() {
  const user = use_auth();
  const feed = use_feed();
  const leaders = use_streak_leaders();
  if (!user) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Longest streaks</CardTitle>
          <CardDescription>The runners who never miss a day</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-1">
            {(leaders.data?.items ?? []).slice(0, 6).map((item) => (
              <li key={item.user_id} className="flex items-center gap-3 py-1.5">
                <PlayerAvatar size="sm" nickname={item.nickname} display_name={item.display_name} avatar_url={item.avatar_url} accent_color={item.accent_color} />
                <PlayerName nickname={item.nickname} display_name={item.display_name} is_verified={item.is_verified} className="flex-1 text-sm" />
                <StreakDisplay size="sm" current={item.current_daily_streak} last_daily_date={null} />
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    );
  }
  const items = feed.data?.items ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Friends activity</CardTitle>
        <CardDescription>You and the runners you follow</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild><Link to="/players"><UsersThree /> Find</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {feed.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : items.length ? (
          <ActivityList items={items} limit={8} />
        ) : (
          <EmptyState layout="inline">
            <EmptyStateTitle>Nothing yet</EmptyStateTitle>
            <EmptyStateDescription>Follow a few runners to see their wins here.</EmptyStateDescription>
            <EmptyStateActions><Button variant="outline" asChild><Link to="/players">Browse players</Link></Button></EmptyStateActions>
          </EmptyState>
        )}
      </CardContent>
    </Card>
  );
}

export function HomePage() {
  const user = use_auth();
  use_document_title(null);
  return (
    <LayoutContainer width="wide" gap={6}>
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <TodayHero />
        {user ? (
          <div className="flex flex-col gap-6">
            <StreakCard />
            <MissionsCard />
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Join the race</CardTitle>
              <CardDescription>Keep a daily streak, collect medals and follow other runners.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button asChild><Link to="/register">Create an account</Link></Button>
              <Button variant="ghost" asChild><Link to="/login">I already have one</Link></Button>
            </CardContent>
          </Card>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <FinishersCard />
        <FriendsCard />
      </div>
    </LayoutContainer>
  );
}
