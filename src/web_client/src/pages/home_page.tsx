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
import { use_feed, use_missions, use_my_profile, use_streak_leaders, use_today_all, use_today_finishers } from '../hooks/use_social';
import { use_theme_choice } from '../hooks/use_theme_choice';
import { TabsContent } from '@/components/ui/tabs';
import { ThemeTabs } from '../components/app/theme_tabs';
import type { today_all_item } from '../api/api_types';
import { theme_catalog, theme_list, type theme_id } from '../shared/themes';
import { format_long_date } from '../shared/format_utils';
import { live_streak, plural } from '../shared/social_format';
import { PlayerAvatar } from '../components/app/player_avatar';
import { PlayerName } from '../components/app/player_name';
import { RankMedal } from '../components/app/rank_medal';
import { use_arena_me } from '../hooks/use_arena';
import { placement_matches, rank_caption } from '../shared/arena_ranks';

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

const finished_statuses = new Set(['won', 'lost', 'expired', 'abandoned']);

/** Today's themed dailies with the viewer's state, plus the themes already finished. */
function use_today_dailies() {
  const all = use_today_all();
  const items = all.data?.items ?? [];
  const done = new Set(items.filter((item) => item.my_status && finished_statuses.has(item.my_status)).map((item) => item.theme));
  return { all, items, done };
}

function TodayHero({ theme, on_theme }: { theme: theme_id; on_theme: (theme: theme_id) => void }) {
  const user = use_auth();
  const { all, items, done } = use_today_dailies();
  const utc_date = all.data?.utc_date;
  return (
    <section className="min-w-0 rounded-xl bg-card p-5 ring-1 ring-border sm:p-8">
      <div className="flex h-full flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-3xl font-medium tracking-tight text-foreground">Today’s races</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <span>{utc_date ? format_long_date(utc_date) : '…'}</span>
            <span>New races in <NextRaceClock /></span>
            {user && items.length ? (
              <span>
                <span className="tabular-nums text-foreground">{done.size}</span> of <span className="tabular-nums">{items.length}</span> dailies done
              </span>
            ) : null}
          </div>
        </div>
        <ThemeTabs value={theme} on_change={(next) => (next === 'any' ? undefined : on_theme(next))} done={done} label="Today’s themed races">
          {theme_list.map((info) => (
            <TabsContent key={info.id} value={info.id} className="pt-5">
              <ThemeRace theme={info.id} item={items.find((item) => item.theme === info.id)} loading={all.isLoading} failed={all.isError} />
            </TabsContent>
          ))}
        </ThemeTabs>
      </div>
    </section>
  );
}

/** One theme's daily: description and finishers, start → target, the main action and, once played, your route. */
function ThemeRace({ theme, item, loading, failed }: { theme: theme_id; item: today_all_item | undefined; loading: boolean; failed: boolean }) {
  const user = use_auth();
  const info = theme_catalog[theme];
  const status = item?.my_status ?? null;
  const finished = status !== null && finished_statuses.has(status);
  const board = `/leaderboards?tab=today&theme=${theme}`;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <span>{info.description}</span>
        <HeroFinishers theme={theme} />
      </div>
      {loading ? (
        <Skeleton className="h-32 w-full" />
      ) : item ? (
        <RaceCards start={item.start} target={item.target} />
      ) : (
        <p className="text-sm text-muted-foreground">{failed ? 'Today’s races could not be loaded. Try again in a minute' : 'This race is being prepared. Try again in a minute'}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {finished ? (
          <Button size="lg" variant="outline" asChild><Link to={board}>See the {info.label.toLowerCase()} leaderboard</Link></Button>
        ) : (
          <Button size="lg" asChild>
            <Link to={user ? `/play/daily?theme=${theme}` : '/register'}>
              {!user ? 'Sign up and race' : status === 'active' ? 'Resume your race' : 'Start today’s race'} <ArrowRight />
            </Link>
          </Button>
        )}
        <Button size="lg" variant="ghost" asChild>
          <Link to={`/play/practice?theme=${theme}`}><Shuffle /> Practice</Link>
        </Button>
      </div>
      {finished && user && item?.my_attempt_id ? <TodayRouteTrail attempt_id={item.my_attempt_id} /> : null}
    </div>
  );
}

/** Your route through one of today's dailies, drawn as a chain of article links (the WikiRun signature). */
function TodayRouteTrail({ attempt_id }: { attempt_id: string }) {
  const result = useQuery({ queryKey: ['result', attempt_id], queryFn: () => api_client.get_result(attempt_id) });
  if (!result.data) return null;
  const data = result.data;
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-5">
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

function HeroFinishers({ theme }: { theme: theme_id }) {
  const finishers = use_today_finishers(theme);
  if (!finishers.data) return null;
  if (!finishers.data.items.length) return <span>Nobody has finished this one yet</span>;
  return (
    <Link to={`/leaderboards?tab=today&theme=${theme}`} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
          {state === 'at_risk' ? 'Finish any of today’s dailies to keep it alive' : state === 'done_today' ? 'Safe until tomorrow, 00:00 UTC' : 'Finish a daily to start a streak'}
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

/** Your ranked class at a glance, with the way into a match. */
function RankedCard() {
  const me = use_arena_me();
  const rank = me.data?.rank;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ranked</CardTitle>
        <CardDescription>
          {!rank
            ? 'One on one on the same pair of articles'
            : rank.placement_left > 0
              ? `${placement_matches - rank.placement_left} of ${placement_matches} placement matches played`
              : `${me.data!.wins} won · ${me.data!.losses} lost`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4">
        {me.isLoading ? (
          <Skeleton className="h-10 w-40" />
        ) : (
          <div className="flex items-center gap-3">
            <RankMedal rank_id={rank?.rank_id ?? 'unranked'} size={32} />
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">{rank ? rank_caption(rank) : 'Unranked'}</span>
              {rank && rank.placement_left === 0 ? <span className="text-xs tabular-nums text-muted-foreground">{rank.display_rating}</span> : null}
            </div>
          </div>
        )}
        <Button variant="outline" size="sm" asChild><Link to="/arena">Find a match</Link></Button>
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

function FinishersCard({ theme }: { theme: theme_id }) {
  const finishers = use_today_finishers(theme);
  const items = finishers.data?.items ?? [];
  const label = theme_catalog[theme].label;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Today’s finishers</CardTitle>
        <CardDescription>
          {items.length ? `${plural(items.length, 'runner')} finished the ${label.toLowerCase()} daily` : `Nobody has finished the ${label.toLowerCase()} daily yet`}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild><Link to={`/leaderboards?tab=today&theme=${theme}`}>All</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {finishers.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : items.length ? (
          <FinishersList items={items} limit={8} />
        ) : (
          <Button variant="outline" asChild>
            <Link to={`/play/daily?theme=${theme}`}>Be the first <ArrowRight /></Link>
          </Button>
        )}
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
        <CardTitle>Activity</CardTitle>
        <CardDescription>You and the runners you follow</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild><Link to="/players"><UsersThree /> Find</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {feed.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : items.length ? (
          <ActivityList items={items} limit={8} me={user.nickname} />
        ) : (
          <EmptyState layout="inline">
            <EmptyStateTitle>Nothing yet</EmptyStateTitle>
            <EmptyStateDescription>Follow a few runners to see their wins here</EmptyStateDescription>
            <EmptyStateActions><Button variant="outline" asChild><Link to="/players">Browse players</Link></Button></EmptyStateActions>
          </EmptyState>
        )}
      </CardContent>
    </Card>
  );
}

export function HomePage() {
  const user = use_auth();
  const [theme, choose_theme] = use_theme_choice();
  use_document_title(null);
  return (
    <LayoutContainer width="wide" gap={6}>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <TodayHero theme={theme} on_theme={choose_theme} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <FinishersCard theme={theme} />
            <FriendsCard />
          </div>
        </div>
        {user ? (
          <div className="flex flex-col gap-6">
            <StreakCard />
            <RankedCard />
            <MissionsCard />
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Join the race</CardTitle>
              <CardDescription>Keep a daily streak, collect medals and follow other runners</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button asChild><Link to="/register">Create an account</Link></Button>
              <Button variant="ghost" asChild><Link to="/login">I already have one</Link></Button>
            </CardContent>
          </Card>
        )}
      </div>
    </LayoutContainer>
  );
}
