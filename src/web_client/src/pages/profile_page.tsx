import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowRight, BookOpen, Calendar, Check, Fire, GearSix, MapPin, Star, Trophy, UserCheck, UserPlus, UsersThree } from 'koala-icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleIcon, CollapsibleTrigger } from '@/components/ui/collapsible';
import { DescriptionDetails, DescriptionList, DescriptionListItem, DescriptionTerm } from '@/components/ui/description-list';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateTitle } from '@/components/ui/empty-state';
import { CalendarHeatmap } from '@/components/ui/heatmap';
import { LayoutContainer } from '@/components/ui/layout';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup, StatLabel, StatValue } from '@/components/ui/stat';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { error_message } from '../api/api_client';
import type { achievement, player_card, public_profile } from '../api/social_types';
import { ActivityList } from '../components/app/activity_list';
import { CountryFlag, RegionFlag } from '../components/app/country_flag';
import { MedalIcon, MedalRow } from '../components/app/medal_row';
import { PlayerAvatar } from '../components/app/player_avatar';
import { PlayerName, VerifiedMark } from '../components/app/player_name';
import { ReplayButton } from '../components/app/replay_button';
import { StreakDisplay } from '../components/app/streak_display';
import { use_auth } from '../hooks/use_auth';
import { use_document_title } from '../hooks/use_document_title';
import {
  use_follow_list,
  use_follow_toggle,
  use_profile,
  use_profile_achievements,
  use_profile_activity,
  use_profile_attempts,
  use_profile_heatmap,
} from '../hooks/use_social';
import { status_label, wikipedia_url } from '../shared/format_utils';
import { achievement_icon_url } from '../shared/geo_data';
import { accent_hex, format_duration_ms, format_number, format_percent, level_progress, live_streak, plural } from '../shared/social_format';
import { ModeBadge, ThemeBadge } from '../components/app/race_badges';
import { ArenaHistoryList, RecentForm } from '../components/app/arena_parts';
import { RankMedal, RankMedalTile } from '../components/app/rank_medal';
import { use_arena_history, use_arena_player } from '../hooks/use_arena';
import { placement_matches, rank_caption } from '../shared/arena_ranks';

function Banner({ profile }: { profile: public_profile }) {
  const accent = accent_hex(profile.accent_color);
  return (
    <div className="relative h-36 overflow-hidden rounded-xl ring-1 ring-border sm:h-48 lg:h-56" data-slot="profile_banner">
      {profile.banner_url ? (
        <img src={profile.banner_url} alt="" className="size-full object-cover" />
      ) : (
        <div className="size-full" style={{ backgroundColor: `color-mix(in oklch, ${accent} 22%, var(--muted))` }} />
      )}
    </div>
  );
}

function FollowButton({ profile }: { profile: public_profile }) {
  const toggle = use_follow_toggle(profile.nickname);
  const [optimistic, set_optimistic] = useState<boolean | null>(null);
  const following = optimistic ?? Boolean(profile.is_following);
  const on_click = (): void => {
    const next = !following;
    set_optimistic(next);
    toggle.mutate(next, {
      onSuccess: () => toast.success(next ? `You follow @${profile.nickname}` : `You unfollowed @${profile.nickname}`),
      onError: (cause) => {
        set_optimistic(null);
        toast.error(error_message(cause));
      },
      onSettled: () => set_optimistic(null),
    });
  };
  return (
    <Button variant={following ? 'outline' : 'primary'} onClick={on_click} loading={toggle.isPending}>
      {following ? <Check /> : <UserPlus />} {following ? (profile.is_friend ? 'Friends' : 'Following') : 'Follow'}
    </Button>
  );
}

function LevelCard({ profile }: { profile: public_profile }) {
  const progress = level_progress(profile.xp, { level: profile.level, xp_into_level: profile.xp_into_level ?? profile.stats.xp_into_level, xp_for_next_level: profile.xp_for_next_level ?? profile.stats.xp_for_next_level });
  return (
    <Stat>
      <StatLabel>Level</StatLabel>
      <StatValue>{progress.level}</StatValue>
      <div className="mt-2 flex flex-col gap-1">
        <Progress value={progress.percent} size="xs" tone="brand" aria-label="Progress to the next level" />
        <span className="text-xs tabular-nums text-muted-foreground">{format_number(progress.xp_into_level)} / {format_number(progress.xp_for_next_level)} XP · {format_number(profile.xp)} total</span>
      </div>
    </Stat>
  );
}

function RankedCard({ nickname }: { nickname: string }) {
  const arena = use_arena_player(nickname);
  const data = arena.data;
  if (!data) return null;
  const placing = data.rank.placement_left > 0;
  return (
    <Stat data-testid="ranked_stat">
      <StatLabel>Ranked</StatLabel>
      <div className="mt-1 flex items-center gap-3">
        <RankMedal rank_id={data.rank.rank_id} size={32} />
        <div className="flex min-w-0 flex-col">
          <span className="font-heading text-xl font-semibold tracking-tight text-foreground">{placing ? 'Unranked' : rank_caption(data.rank)}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{placing ? `${rank_caption(data.rank)} of ${placement_matches}` : `Rating ${data.rank.display_rating}`}</span>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-muted-foreground">{data.wins}W · {data.losses}L · {data.draws}D</span>
        <RecentForm recent={data.recent.slice(0, 5)} />
      </div>
    </Stat>
  );
}

function RankedTab({ nickname }: { nickname: string }) {
  const history = use_arena_history(nickname, 20);
  if (history.isLoading) return <Skeleton className="h-48 w-full" />;
  if (!history.data?.items.length) return <p className="py-6 text-sm text-muted-foreground">No ranked matches yet</p>;
  return (
    <div className="rounded-lg bg-card px-4 ring-1 ring-border">
      <ArenaHistoryList rows={history.data.items} />
    </div>
  );
}

function ArenaMedal({ nickname }: { nickname: string }) {
  const arena = use_arena_player(nickname);
  if (!arena.data || (arena.data.games === 0 && arena.data.rank.placement_left > 0)) return null;
  return <RankMedalTile rank={arena.data.rank} />;
}

function StreakCard({ profile }: { profile: public_profile }) {
  return (
    <Stat>
      <StatLabel>Daily streak</StatLabel>
      <div className="mt-1">
        <StreakDisplay size="lg" current={profile.stats.current_daily_streak} last_daily_date={profile.stats.last_daily_date} />
      </div>
      <span className="mt-2 text-xs text-muted-foreground tabular-nums">Best {plural(profile.stats.longest_daily_streak, 'day')} · {plural(profile.stats.daily_played, 'daily', 'dailies')}</span>
    </Stat>
  );
}

function Section({ title, children, default_open = true }: { title: string; children: React.ReactNode; default_open?: boolean }) {
  const [open, set_open] = useState(default_open);
  return (
    <Collapsible open={open} onOpenChange={set_open} className="rounded-lg bg-card ring-1 ring-border">
      <CollapsibleTrigger asChild>
        <button type="button" className="flex w-full cursor-pointer items-center justify-between rounded-lg px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="eyebrow">{title}</span>
          <CollapsibleIcon />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-4 pb-4">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function InformationSection({ profile }: { profile: public_profile }) {
  return (
    <Section title="Information">
      {profile.bio ? <p className="mb-3 whitespace-pre-line text-sm text-body">{profile.bio}</p> : <p className="mb-3 text-sm text-muted-foreground">No bio yet</p>}
      <DescriptionList divided>
        <DescriptionListItem>
          <DescriptionTerm><MapPin /> From</DescriptionTerm>
          <DescriptionDetails>
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {profile.country ? <><CountryFlag code={profile.country.code} label={profile.country.name} size={12} /> {profile.country.name}</> : '-'}
              {profile.region ? <><span className="text-muted-foreground">·</span><RegionFlag code={profile.region.code} label={profile.region.name} size={12} /> {profile.region.name}</> : null}
            </span>
          </DescriptionDetails>
        </DescriptionListItem>
        {profile.favorite_article ? (
          <DescriptionListItem>
            <DescriptionTerm><BookOpen /> Favourite article</DescriptionTerm>
            <DescriptionDetails>
              <a href={wikipedia_url(profile.favorite_article)} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">{profile.favorite_article}</a>
            </DescriptionDetails>
          </DescriptionListItem>
        ) : null}
        <DescriptionListItem>
          <DescriptionTerm><Calendar /> Joined</DescriptionTerm>
          <DescriptionDetails>{new Date(profile.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</DescriptionDetails>
        </DescriptionListItem>
        <DescriptionListItem>
          <DescriptionTerm><UsersThree /> Community</DescriptionTerm>
          <DescriptionDetails className="tabular-nums">{profile.followers_count} followers · {profile.following_count} following</DescriptionDetails>
        </DescriptionListItem>
      </DescriptionList>
    </Section>
  );
}

function ActivitySection({ nickname }: { nickname: string }) {
  const activity = use_profile_activity(nickname);
  const items = activity.data?.items ?? [];
  return (
    <Section title="Activity">
      {activity.isLoading ? <Skeleton className="h-32 w-full" /> : items.length ? <ActivityList items={items} limit={6} /> : <p className="text-sm text-muted-foreground">No activity yet</p>}
    </Section>
  );
}

function HeatmapCard({ nickname }: { nickname: string }) {
  const heatmap = use_profile_heatmap(nickname);
  const data = useMemo(() => (heatmap.data?.days ?? []).map((day) => ({ date: day.date, value: day.value })), [heatmap.data]);
  const to = heatmap.data?.to ? new Date(`${heatmap.data.to}T00:00:00Z`) : new Date();
  const from = new Date(to.getTime() - 364 * 86400000);
  const completed = data.filter((day) => day.value > 0).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily completions</CardTitle>
        <CardDescription>{heatmap.data ? `${plural(completed, 'daily', 'dailies')} in the last year` : 'The last 365 days'}</CardDescription>
      </CardHeader>
      <CardContent>
        {heatmap.isLoading ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <CalendarHeatmap
            data={data}
            from={from}
            to={to}
            domain={[0, 2]}
            steps={2}
            color="brand"
            label="Daily races completed per day"
            valueFormatter={(value) => (value >= 2 ? 'won' : value >= 1 ? 'finished' : 'not played')}
            locale="en-GB"
          />
        )}
      </CardContent>
    </Card>
  );
}

function StatsGrid({ profile }: { profile: public_profile }) {
  const stats = profile.stats;
  const rows: [string, string][] = [
    ['Races', format_number(stats.races_total)],
    ['Win rate', format_percent(stats.win_rate)],
    ['Dailies won', `${format_number(stats.daily_won)} / ${format_number(stats.daily_played)}`],
    ['Practice won', `${format_number(stats.practice_won)} / ${format_number(stats.practice_played)}`],
    ['Best score', format_number(stats.best_score)],
    ['Fastest win', format_duration_ms(stats.fastest_win_ms)],
    ['Fewest clicks', format_number(stats.fewest_hops_win)],
    ['Avg clicks (wins)', stats.avg_hops_won === null ? '-' : String(stats.avg_hops_won)],
    ['Articles visited', format_number(stats.total_clicks)],
    ['Time racing', format_duration_ms(stats.total_time_ms)],
    ['Hints used', format_number(stats.hints_used_total)],
    ['Achievements', format_number(profile.achievements_unlocked_count)],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Stats</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

export function AchievementTile({ item }: { item: achievement }) {
  const unlocked = Boolean(item.unlocked_at);
  const tier_tone = item.tier === 'gold' ? 'text-warning' : item.tier === 'silver' ? 'text-muted-foreground' : 'text-orange';
  return (
    <li
      className={cn('flex gap-3 rounded-md p-3 ring-1 ring-border', unlocked ? 'bg-card' : 'bg-muted/30')}
      data-unlocked={unlocked ? 'true' : 'false'}
    >
      <span className={cn('grid size-12 shrink-0 place-items-center rounded-sm bg-muted', !unlocked && 'opacity-40 grayscale')}>
        <MedalIcon medal={{ medal_id: item.medal_id, kind: 'achievement', label: item.name, icon_url: achievement_icon_url(item) }} size={32} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={cn('truncate text-sm font-medium', unlocked ? 'text-foreground' : 'text-muted-foreground')}>{item.name}</span>
          <span className={cn('text-[11px] font-medium capitalize', tier_tone)}>{item.tier}</span>
        </div>
        <p className="line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
        {!unlocked && item.target && item.target > 1 ? (
          <div className="mt-1.5 flex items-center gap-2">
            <Progress value={Math.round(((item.progress ?? 0) / item.target) * 100)} size="xs" className="flex-1" aria-label={`${item.name} progress`} />
            <span className="text-[11px] tabular-nums text-muted-foreground">{item.progress ?? 0}/{item.target}</span>
          </div>
        ) : unlocked ? (
          <span className="mt-1 block text-[11px] text-muted-foreground">+{item.xp} XP</span>
        ) : null}
      </div>
    </li>
  );
}

function AchievementsTab({ nickname }: { nickname: string }) {
  const achievements = use_profile_achievements(nickname);
  const items = [...(achievements.data ?? [])].sort((left, right) => Number(Boolean(right.unlocked_at)) - Number(Boolean(left.unlocked_at)));
  if (achievements.isLoading) return <Skeleton className="h-64 w-full" />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => <AchievementTile key={item.achievement_id} item={item} />)}
    </ul>
  );
}

function RacesTab({ nickname }: { nickname: string }) {
  const attempts = use_profile_attempts(nickname);
  const items = attempts.data?.items ?? [];
  if (attempts.isLoading) return <Skeleton className="h-48 w-full" />;
  if (!items.length) return <p className="py-6 text-sm text-muted-foreground">No finished races yet</p>;
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg bg-card ring-1 ring-border">
      {items.map((item) => (
        <li key={item.attempt_id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex shrink-0 items-center gap-2 sm:w-72">
            <ModeBadge mode={item.mode} size="sm" />
            {item.theme && (item.mode === 'daily' || item.theme !== 'general') ? <ThemeBadge theme={item.theme} label={item.theme_label} size="sm" /> : null}
            <span className="ms-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground sm:ms-0">{item.utc_date ?? item.finished_at.slice(0, 10)}</span>
          </div>
          <div className="min-w-0 flex-1 text-sm">
            <span className="text-foreground">{item.start_title}</span>
            <ArrowRight className="mx-1.5 inline size-3.5 text-muted-foreground" />
            <span className="text-foreground">{item.target_title}</span>
            {item.route_titles === null ? <span className="ml-2 text-xs text-muted-foreground">(route hidden until the day ends)</span> : null}
          </div>
          <div className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted-foreground">
            <span className={item.status === 'won' ? 'text-success-strong' : ''}>{status_label(item.status as never)}</span>
            <span>{item.hops} clicks</span>
            <span className="w-16 text-right font-semibold text-foreground">{item.score ?? 0} pts</span>
            <ReplayButton attempt_id={item.attempt_id} label={`Watch replay: ${item.start_title} → ${item.target_title}`} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function PeopleGrid({ items }: { items: player_card[] }) {
  if (!items.length) return <p className="py-6 text-sm text-muted-foreground">Nobody here yet</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <li key={item.user_id} className="flex items-center gap-3 rounded-md bg-card p-3 ring-1 ring-border">
          <PlayerAvatar nickname={item.nickname} display_name={item.display_name} avatar_url={item.avatar_url} accent_color={item.accent_color} />
          <div className="min-w-0 flex-1">
            <PlayerName nickname={item.nickname} display_name={item.display_name} is_verified={item.is_verified} className="text-sm" />
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {item.country ? <CountryFlag code={item.country.code} label={item.country.name} size={10} /> : null}
              <span>@{item.nickname}</span>
              {item.level ? <span>· Lv {item.level}</span> : null}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function FollowTab({ nickname, which }: { nickname: string; which: 'followers' | 'following' }) {
  const list = use_follow_list(nickname, which);
  if (list.isLoading) return <Skeleton className="h-40 w-full" />;
  return <PeopleGrid items={list.data?.items ?? []} />;
}

function ProfileHeader({ profile, is_me, logged_in }: { profile: public_profile; is_me: boolean; logged_in: boolean }) {
  const live = live_streak(profile.stats.current_daily_streak, profile.stats.last_daily_date);
  const name = profile.display_name || profile.nickname;
  return (
    <div className="flex flex-col gap-4">
      <Banner profile={profile} />
      <div className="-mt-14 flex flex-col gap-4 px-2 sm:-mt-16 sm:flex-row sm:items-end sm:px-6">
        <div className="rounded-xl bg-background p-1.5 ring-1 ring-border">
          <PlayerAvatar size="xl" nickname={profile.nickname} display_name={profile.display_name} avatar_url={profile.avatar_url} accent_color={profile.accent_color} className="!size-24 rounded-lg text-2xl sm:!size-28" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:pb-1">
          <h1 className="flex min-w-0 items-center gap-2 font-heading font-semibold tracking-tight text-4xl leading-tight text-foreground">
            <span className="truncate">{name}</span>
            {profile.is_verified ? <VerifiedMark size={20} /> : null}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>@{profile.nickname}</span>
            {profile.country ? (
              <span className="inline-flex items-center gap-1.5">
                · <CountryFlag code={profile.country.code} label={profile.country.name} size={11} /> {profile.region?.name ?? profile.country.name}
              </span>
            ) : null}
            {profile.is_friend ? <Badge size="sm" variant="success" appearance="modern"><UserCheck /> Friend</Badge> : null}
          </div>
        </div>
        <div className="flex gap-2 sm:pb-1">
          {is_me ? (
            <Button variant="primary" asChild><Link to="/me/settings"><GearSix /> Edit profile</Link></Button>
          ) : logged_in ? (
            <FollowButton profile={profile} />
          ) : (
            <Button asChild><Link to="/register"><UserPlus /> Follow</Link></Button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3 px-2 sm:px-6">
        <div>
          <div className="eyebrow mb-2">Medals</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ArenaMedal nickname={profile.nickname} />
            <MedalRow medals={profile.medals} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="teal" appearance="modern" size="lg"><Star /> Level {profile.level}</Badge>
          <Badge variant={live > 0 ? 'orange' : 'default'} appearance="modern" size="lg"><Fire /> {live}-day streak</Badge>
          <Badge variant="purple" appearance="modern" size="lg"><Trophy /> {profile.achievements_unlocked_count} {profile.achievements_unlocked_count === 1 ? 'achievement' : 'achievements'}</Badge>
          <Badge variant="info" appearance="modern" size="lg"><UsersThree /> {profile.followers_count} {profile.followers_count === 1 ? 'follower' : 'followers'}</Badge>
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { nickname = '' } = useParams();
  const user = use_auth();
  const profile = use_profile(nickname);
  use_document_title(profile.data ? `${profile.data.display_name || profile.data.nickname} (@${profile.data.nickname})` : 'Profile');

  if (profile.isLoading) {
    return (
      <LayoutContainer width="wide" gap={6}>
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-24 w-80" />
      </LayoutContainer>
    );
  }
  if (!profile.data) {
    return (
      <LayoutContainer width="narrow">
        <EmptyState>
          <EmptyStateTitle><h1>No runner called @{nickname}</h1></EmptyStateTitle>
          <EmptyStateDescription>{error_message(profile.error)}</EmptyStateDescription>
          <EmptyStateActions><Button asChild><Link to="/players">Browse players</Link></Button></EmptyStateActions>
        </EmptyState>
      </LayoutContainer>
    );
  }
  const data = profile.data;
  const is_me = Boolean(user && user.user_id === data.user_id);
  return (
    <LayoutContainer width="wide" gap={6}>
      <ProfileHeader profile={data} is_me={is_me} logged_in={Boolean(user)} />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="order-2 min-w-0 lg:order-1">
          <Tabs defaultValue="overview" variant="line">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="achievements">Achievements</TabsTrigger>
              <TabsTrigger value="races">Races</TabsTrigger>
              <TabsTrigger value="ranked">Ranked</TabsTrigger>
              <TabsTrigger value="followers">Followers</TabsTrigger>
              <TabsTrigger value="following">Following</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="flex flex-col gap-6 pt-4">
              {data.showcase_medals.length ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Showcase</CardTitle>
                    <CardDescription>Medals {is_me ? 'you' : 'they'} pinned</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="flex flex-wrap gap-3">
                      {data.showcase_medals.map((item) => (
                        <li key={item.medal_id} className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2 text-sm ring-1 ring-inset ring-border">
                          <MedalIcon medal={item} size={32} />
                          <span className="text-foreground">{item.label}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ) : null}
              <HeatmapCard nickname={data.nickname} />
              <StatsGrid profile={data} />
            </TabsContent>
            <TabsContent value="achievements" className="pt-4"><AchievementsTab nickname={data.nickname} /></TabsContent>
            <TabsContent value="races" className="pt-4"><RacesTab nickname={data.nickname} /></TabsContent>
            <TabsContent value="ranked" className="pt-4"><RankedTab nickname={data.nickname} /></TabsContent>
            <TabsContent value="followers" className="pt-4"><FollowTab nickname={data.nickname} which="followers" /></TabsContent>
            <TabsContent value="following" className="pt-4"><FollowTab nickname={data.nickname} which="following" /></TabsContent>
          </Tabs>
        </div>
        <aside className="order-1 flex flex-col gap-4 lg:order-2">
          <StatGroup columns={2} className="lg:grid-cols-1">
            <LevelCard profile={data} />
            <StreakCard profile={data} />
            <RankedCard nickname={data.nickname} />
          </StatGroup>
          <InformationSection profile={data} />
          <ActivitySection nickname={data.nickname} />
        </aside>
      </div>
    </LayoutContainer>
  );
}
