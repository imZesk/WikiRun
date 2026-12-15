import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Copy, PlayCircle, Gift, Shuffle, Sparkle, Star, Trophy } from 'koala-icons';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LayoutContainer, PageHeader, PageHeaderActions, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup, StatLabel, StatValue } from '@/components/ui/stat';
import { toast } from '@/components/ui/toast';
import { api_client, api_error, error_message } from '../api/api_client';
import type { title_ref } from '../api/api_types';
import { social_api } from '../api/social_api';
import type { achievement } from '../api/social_types';
import { MedalIcon } from '../components/app/medal_row';
import { replay_path } from '../components/app/replay_button';
import { use_auth } from '../hooks/use_auth';
import { use_document_title } from '../hooks/use_document_title';
import { take_reward_snapshot } from '../hooks/use_rewards';
import { build_share_text, elapsed_seconds, result_subtitle } from '../shared/format_utils';
import { achievement_icon_url } from '../shared/geo_data';
import { diff_rewards, has_rewards, load_baseline, rewards_to_diff, type reward_diff } from '../shared/reward_diff';
import { level_progress } from '../shared/social_format';
import { ModeBadge, StatusBadge, ThemeBadge } from '../components/app/race_badges';
import { use_today_all } from '../hooks/use_social';
import { theme_label_of } from '../shared/themes';

function RouteLine({ route, highlight_last = true }: { route: title_ref[]; highlight_last?: boolean }) {
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-sm">
      {route.map((step, index) => (
        <li key={`${step.title}-${index}`} className="flex items-center gap-1.5">
          {index > 0 ? <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" /> : null}
          <span
            className={
              index === route.length - 1 && highlight_last
                ? 'rounded-sm bg-brand/15 px-2 py-0.5 font-medium text-foreground'
                : 'rounded-sm bg-muted px-2 py-0.5 text-foreground'
            }
          >
            {step.display_title || step.title}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * What this attempt earned. Prefers social_service's per-attempt GET /me/rewards/{attempt_id} (exact, works after a
 * reload); it answers 404 until the outbox delivered the event, so it is polled. Falls back to diffing the snapshot
 * taken before the race when that endpoint is unavailable. `fresh` = the race was just played in this tab (toasts).
 */
function use_reward_diff(attempt_id: string, nickname: string | undefined, ready: boolean): { diff: reward_diff | null; settled: boolean; fresh: boolean } {
  const [diff, set_diff] = useState<reward_diff | null>(null);
  const [settled, set_settled] = useState(false);
  const [fresh, set_fresh] = useState(false);
  useEffect(() => {
    if (!ready || !nickname) return;
    const baseline = load_baseline(attempt_id);
    set_fresh(Boolean(baseline));
    let cancelled = false;
    let tries = 0;
    const finish = (next: reward_diff | null): void => {
      if (cancelled) return;
      if (next) set_diff(next);
      set_settled(true);
    };
    const snapshot_diff = async (): Promise<void> => {
      if (!baseline) return finish(null);
      try {
        finish(diff_rewards(baseline, await take_reward_snapshot(nickname)));
      } catch {
        finish(null);
      }
    };
    const poll = async (): Promise<void> => {
      tries += 1;
      try {
        const rewards = await social_api.get_attempt_rewards(attempt_id);
        finish(rewards_to_diff(rewards, baseline));
      } catch (cause) {
        if (cancelled) return;
        // 404 = social_service has not processed the attempt yet (outbox lag, or social_service briefly down)
        if (cause instanceof api_error && cause.status_code === 404 && tries < 12) {
          window.setTimeout(() => void poll(), 1200);
          return;
        }
        await snapshot_diff();
      }
    };
    void poll();
    return () => {
      cancelled = true;
    };
  }, [attempt_id, nickname, ready]);
  return { diff, settled, fresh };
}

function RewardsCard({ diff, settled, xp_now, catalog }: { diff: reward_diff | null; settled: boolean; xp_now: number | null; catalog: achievement[] }) {
  if (!diff && !settled) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rewards</CardTitle>
          <CardDescription>Counting your XP…</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-3 w-full" />
        </CardContent>
      </Card>
    );
  }
  if (!diff) return null;
  const progress = xp_now !== null ? level_progress(xp_now) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Rewards</CardTitle>
        <CardDescription>{has_rewards(diff) ? 'What this race earned you' : 'Nothing new this time. Missions still count your clicks'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-end gap-3">
          <span className="font-heading font-semibold tracking-tight text-5xl leading-none text-brand tabular-nums">
            +<AnimatedNumber value={diff.xp_gained} />
          </span>
          <span className="pb-1 text-sm text-muted-foreground">XP</span>
          {diff.level_after > diff.level_before ? <Badge variant="success" appearance="modern" className="mb-1"><Star /> Level {diff.level_after}</Badge> : null}
        </div>
        {progress ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Level {progress.level}</span>
              <span className="tabular-nums">{progress.xp_into_level} / {progress.xp_for_next_level} XP</span>
            </div>
            <Progress value={progress.percent} tone="brand" aria-label="Progress to the next level" />
          </div>
        ) : null}
        {diff.new_achievements.length ? (
          <div className="flex flex-col gap-2">
            <div className="eyebrow">Achievements unlocked</div>
            <ul className="flex flex-wrap gap-2">
              {diff.new_achievements.map((id) => {
                const item = catalog.find((entry) => entry.achievement_id === id);
                return (
                  <li key={id} className="flex items-center gap-2 rounded-sm bg-muted px-2.5 py-1.5 text-sm">
                    <MedalIcon medal={{ medal_id: id, kind: 'achievement', label: item?.name ?? id, icon_url: achievement_icon_url({ achievement_id: id, icon_url: item?.icon_url }) }} size={20} />
                    {item?.name ?? id}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {diff.mission_changes.length ? (
          <div className="flex flex-col gap-2">
            <div className="eyebrow">Missions</div>
            <ul className="flex flex-col gap-2">
              {diff.mission_changes.map((change) => (
                <li key={change.key} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-foreground">{change.title}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {change.completed_now ? <Badge variant="success" appearance="modern" size="sm"><Gift /> Ready to claim</Badge> : `${change.after} / ${change.target}`}
                  </span>
                </li>
              ))}
            </ul>
            <Button variant="outline" size="sm" asChild className="self-start">
              <Link to="/missions">Open missions</Link>
            </Button>
          </div>
        ) : null}
        {diff.streak_after > 0 ? (
          <p className="text-sm text-muted-foreground">Daily streak: <b className="text-foreground">{diff.streak_after} {diff.streak_after === 1 ? 'day' : 'days'}</b></p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function ResultPage() {
  const { attempt_id = '' } = useParams();
  const user = use_auth();
  const client = useQueryClient();
  const result = useQuery({ queryKey: ['result', attempt_id], queryFn: () => api_client.get_result(attempt_id), retry: false });
  const catalog = useQuery({ queryKey: ['achievements', 'catalog'], queryFn: social_api.get_achievement_catalog, staleTime: Infinity });
  const { diff, settled, fresh } = use_reward_diff(attempt_id, user?.nickname, Boolean(result.data));
  const my_profile = useQuery({ queryKey: ['me', 'profile', user?.user_id, 'result', settled], queryFn: social_api.get_my_profile, enabled: Boolean(user) && settled });
  const today_all = use_today_all();
  const [copied, set_copied] = useState(false);
  const toasted = useRef(false);
  use_document_title('Race result');

  useEffect(() => {
    if (!diff || !settled || toasted.current) return;
    toasted.current = true;
    if (!fresh) return;
    // social_service has counted the race now: boards and profile (streak, heatmap) can show it.
    void client.invalidateQueries({ queryKey: ['leaderboards'] });
    void client.invalidateQueries({ queryKey: ['profile'] });
    if (!has_rewards(diff)) return;
    void client.invalidateQueries({ queryKey: ['me'] });
    // newest toast is in front: missions first, achievements, then XP on top
    const completed = diff.mission_changes.filter((change) => change.completed_now);
    if (completed.length) toast.info(`${completed.length === 1 ? 'Mission' : 'Missions'} complete`, { description: completed.map((item) => item.title).join(', '), action: { label: 'Claim', onClick: () => window.location.assign('/missions') } });
    // one toast for all achievements: a first daily can unlock eight at once
    const names = diff.new_achievements.map((id) => catalog.data?.find((item) => item.achievement_id === id)?.name ?? id);
    if (names.length === 1) toast(`Achievement unlocked: ${names[0]}`, { variant: 'success' });
    else if (names.length > 1) {
      const shown = names.slice(0, 3).join(', ');
      toast(`${names.length} achievements unlocked`, { variant: 'success', description: names.length > 3 ? `${shown} and ${names.length - 3} more` : shown });
    }
    if (diff.xp_gained > 0) toast.success(`+${diff.xp_gained} XP`, { description: diff.level_after > diff.level_before ? `You reached level ${diff.level_after}.` : undefined });
  }, [diff, settled, fresh, catalog.data, client]);

  if (result.isLoading) {
    return (
      <LayoutContainer width="default" gap={6}>
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-32 w-full" />
      </LayoutContainer>
    );
  }
  if (!result.data) {
    return (
      <LayoutContainer width="narrow" gap={4}>
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderHeading>Result not available</PageHeaderHeading>
            <PageHeaderDescription>{error_message(result.error)}</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeader>
        <Button asChild className="self-start"><Link to="/">Back home</Link></Button>
      </LayoutContainer>
    );
  }

  const data = result.data;
  const target = data.route[data.route.length - 1];
  const won = data.status === 'won';
  const is_daily = (data.mode ?? 'daily') === 'daily';
  const theme_name = theme_label_of(data.theme, data.theme_label);
  const label = data.mode === 'practice' ? 'practice' : `${data.utc_date ?? ''} ${theme_name.toLowerCase()}`.trim();
  // Next themed daily still open today, so a runner can chain the five.
  const next_daily = is_daily ? (today_all.data?.items ?? []).find((item) => item.theme !== data.theme && item.my_status === null) : undefined;
  const share = build_share_text({ label, status: data.status, hops: data.hops, elapsed_ms: data.elapsed_ms, score: data.score });
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(share);
      set_copied(true);
      window.setTimeout(() => set_copied(false), 2000);
    } catch {
      toast.error('Copy failed. Select the text and copy it by hand.');
    }
  };

  return (
    <LayoutContainer width="default" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.status} />
            <ModeBadge mode={data.mode ?? 'daily'} />
            {data.theme && (is_daily || data.theme !== 'general') ? <ThemeBadge theme={data.theme} label={data.theme_label} /> : null}
          </div>
          <PageHeaderHeading>
            {won ? `You reached ${target?.display_title ?? 'the target'}` : data.status === 'abandoned' ? 'You gave up this one' : 'The clock won this time'}
          </PageHeaderHeading>
          <PageHeaderDescription>{result_subtitle(data.mode, data.status)}</PageHeaderDescription>
        </PageHeaderContent>
        <PageHeaderActions stretch>
          <Button variant="outline" asChild><Link to={replay_path(data.attempt_id)}><PlayCircle /> Watch replay</Link></Button>
          <Button variant="outline" asChild><Link to={is_daily && data.theme ? `/leaderboards?tab=today&theme=${data.theme}` : '/leaderboards'}><Trophy /> Leaderboards</Link></Button>
          {next_daily ? (
            <Button asChild><Link to={`/play/daily?theme=${next_daily.theme}`}>Next daily: {theme_label_of(next_daily.theme, next_daily.theme_label)} <ArrowRight /></Link></Button>
          ) : (
            <Button asChild><Link to="/play/practice"><Shuffle /> Practice race</Link></Button>
          )}
        </PageHeaderActions>
      </PageHeader>

      <StatGroup columns={3}>
        <Stat>
          <StatLabel>Score</StatLabel>
          <StatValue><AnimatedNumber value={data.score} /></StatValue>
        </Stat>
        <Stat>
          <StatLabel>Clicks</StatLabel>
          <StatValue>{data.hops}{data.shortest_hops ? <span className="text-base text-muted-foreground"> / best {data.shortest_hops}</span> : null}</StatValue>
        </Stat>
        <Stat>
          <StatLabel>Time</StatLabel>
          <StatValue>{elapsed_seconds(data.elapsed_ms)} s</StatValue>
        </Stat>
      </StatGroup>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Your route</CardTitle>
              <CardDescription>{data.hops} {data.hops === 1 ? 'click' : 'clicks'}</CardDescription>
            </CardHeader>
            <CardContent><RouteLine route={data.route} highlight_last={won} /></CardContent>
          </Card>
          {data.shortest_route.length ? (
            <Card>
              <CardHeader>
                <CardTitle>A short route</CardTitle>
                <CardDescription>{data.shortest_hops ?? data.shortest_route.length - 1} clicks, found when the race was made</CardDescription>
              </CardHeader>
              <CardContent><RouteLine route={data.shortest_route} /></CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Share</CardTitle>
              <CardDescription>No spoilers, only the numbers</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <code className="flex-1 rounded-sm bg-muted px-3 py-2 font-mono text-sm text-foreground">{share}</code>
              <Button variant="outline" onClick={() => void copy()}>{copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}</Button>
            </CardContent>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <RewardsCard diff={diff} settled={settled} xp_now={my_profile.data?.xp ?? null} catalog={catalog.data ?? []} />
          <Card variant="outline">
            <CardContent className="flex items-center gap-3 py-4 text-sm text-muted-foreground">
              <Sparkle className="size-5 shrink-0 text-brand" />
              <span>Your profile, streak and heatmap update as soon as the race is counted</span>
            </CardContent>
          </Card>
        </div>
      </div>
    </LayoutContainer>
  );
}
