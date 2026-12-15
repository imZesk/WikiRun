import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowCounterClockwise, ArrowRight, Calendar, FilmStrip, Lock, Pause, Play } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateMedia, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer, PageHeader, PageHeaderActions, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api_client, api_error, error_message } from '../api/api_client';
import type { replay } from '../api/api_types';
import { PlayerAvatar } from '../components/app/player_avatar';
import { PlayerName } from '../components/app/player_name';
import { RetroChrome } from '../components/app/retro_window';
import { use_auth } from '../hooks/use_auth';
import { use_document_title } from '../hooks/use_document_title';
import { use_replay_bridge } from '../hooks/use_replay_bridge';
import { use_profile } from '../hooks/use_social';
import { format_clock, format_long_date, plain_title } from '../shared/format_utils';
import { replay_game_url, replay_speeds, type replay_speed, type replay_state_event } from '../shared/game_bridge';
import { ModeBadge, StatusBadge, ThemeBadge } from '../components/app/race_badges';
import { theme_catalog, theme_list } from '../shared/themes';

function step_offsets(data: replay): number[] {
  return [0, ...data.steps.map((step) => Math.max(0, step.offset_ms))];
}

function ReplayHeader({ data }: { data: replay }) {
  const profile = use_profile(data.player.nickname);
  const card = profile.data;
  return (
    <PageHeader>
      <PageHeaderContent>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={data.status} />
          <ModeBadge mode={data.mode} />
          {data.theme && (data.mode === 'daily' || data.theme !== 'general') ? <ThemeBadge theme={data.theme} label={data.theme_label} /> : null}
          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <Calendar className="size-4" aria-hidden="true" />
            {format_long_date(data.utc_date)}
          </span>
        </div>
        <PageHeaderHeading className="text-balance">
          {plain_title(data.challenge.start.display_title)}{' '}
          <ArrowRight className="inline size-6 align-[-0.1em] text-muted-foreground" aria-label="to" />{' '}
          {plain_title(data.challenge.target.display_title)}
        </PageHeaderHeading>
        <PageHeaderDescription>
          <span className="inline-flex items-center gap-2">
            <PlayerAvatar size="xs" nickname={data.player.nickname} display_name={card?.display_name} avatar_url={card?.avatar_url} accent_color={card?.accent_color} />
            <span>
              Replay of <PlayerName nickname={data.player.nickname} display_name={card?.display_name} is_verified={card?.is_verified} className="text-foreground" />
            </span>
          </span>
        </PageHeaderDescription>
      </PageHeaderContent>
      <PageHeaderActions>
        <dl className="flex items-center gap-5 text-right">
          <div>
            <dt className="eyebrow">Score</dt>
            <dd className="font-heading font-semibold tracking-tight text-2xl leading-tight text-foreground tabular-nums">{data.score}</dd>
          </div>
          <div>
            <dt className="eyebrow">Clicks</dt>
            <dd className="font-heading font-semibold tracking-tight text-2xl leading-tight text-foreground tabular-nums">
              {data.hops}
              {data.shortest_hops ? <span className="text-base text-muted-foreground"> / {data.shortest_hops}</span> : null}
            </dd>
          </div>
          <div>
            <dt className="eyebrow">Time</dt>
            <dd className="font-heading font-semibold tracking-tight text-2xl leading-tight text-foreground tabular-nums">{format_clock(data.elapsed_ms)}</dd>
          </div>
        </dl>
      </PageHeaderActions>
    </PageHeader>
  );
}

function PlaybackBar({ data, state, send }: { data: replay; state: replay_state_event | null; send: ReturnType<typeof use_replay_bridge>['send'] }) {
  const [scrub, set_scrub] = useState<number | null>(null);
  const offsets = useMemo(() => step_offsets(data), [data]);
  const duration = state?.duration_ms ?? Math.max(data.elapsed_ms, offsets[offsets.length - 1] ?? 0, 1);
  const position = scrub ?? state?.position_ms ?? 0;
  const ready = state !== null && (state.phase === 'ready' || state.phase === 'ended');
  const playing = Boolean(state?.playing);
  const current = state?.step_index ?? 0;
  const route = [data.challenge.start, ...data.steps.map((step) => ({ title: step.to_title, display_title: step.display_title }))];

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex items-center gap-2">
            <Button
              iconOnly
              variant="primary"
              disabled={!ready}
              aria-label={playing ? 'Pause' : state?.phase === 'ended' ? 'Play again' : 'Play'}
              onClick={() => send({ action: playing ? 'pause' : 'play' })}
            >
              {playing ? <Pause weight="bold" /> : <Play weight="bold" />}
            </Button>
            <Button iconOnly variant="outline" disabled={!ready} aria-label="Restart" onClick={() => send({ action: 'restart' })}>
              <ArrowCounterClockwise />
            </Button>
          </div>
          <span className="min-w-[6.5rem] font-mono text-sm text-foreground tabular-nums" aria-label="Race clock">
            {format_clock(position)} <span className="text-muted-foreground">/ {format_clock(duration)}</span>
          </span>
          <div className="order-last flex min-w-full flex-1 items-center sm:order-none sm:min-w-[12rem]">
            <Slider
              aria-label="Replay position"
              size="sm"
              min={0}
              max={duration}
              step={100}
              disabled={!ready}
              value={[Math.min(position, duration)]}
              marks={offsets.slice(1)}
              tooltip
              formatValue={(value) => format_clock(value)}
              onValueChange={(value) => set_scrub(value[0] ?? 0)}
              onValueCommit={(value) => {
                send({ action: 'seek', position_ms: value[0] ?? 0 });
                set_scrub(null);
              }}
            />
          </div>
          <ToggleGroup
            type="single"
            variant="segmented"
            size="sm"
            aria-label="Playback speed"
            value={String(state?.speed ?? 1)}
            onValueChange={(value) => {
              const speed = Number(value) as replay_speed;
              if ((replay_speeds as readonly number[]).includes(speed)) send({ action: 'speed', speed });
            }}
          >
            {replay_speeds.map((speed) => (
              <ToggleGroupItem key={speed} value={String(speed)} className="tabular-nums">{speed}×</ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="eyebrow">Route</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              Step {current} of {data.steps.length}
            </span>
          </div>
          <ol className="flex flex-wrap items-center gap-1.5" aria-label="Route of this replay">
            {route.map((step, index) => (
              <li key={`${step.title}-${index}`} className="flex items-center gap-1.5">
                {index > 0 ? <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" /> : null}
                <Chip
                  size="sm"
                  tone={index === route.length - 1 && data.status === 'won' ? 'success' : 'neutral'}
                  selected={index === current}
                  disabled={!ready}
                  aria-current={index === current ? 'step' : undefined}
                  title={index === 0 ? 'Start article' : `Click ${index} at ${format_clock(offsets[index] ?? 0)}`}
                  onClick={() => send({ action: 'seek', position_ms: offsets[index] ?? 0 })}
                >
                  <span className="tabular-nums text-muted-foreground">{index === 0 ? 'Start' : index}</span>
                  {plain_title(step.display_title || step.title)}
                </Chip>
              </li>
            ))}
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}

function ReplayPlayer({ data }: { data: replay }) {
  const frame_ref = useRef<HTMLIFrameElement>(null);
  const navigate = useNavigate();
  const { state, send } = use_replay_bridge(frame_ref, data.attempt_id, (path) => navigate(path));
  const index = state?.step_index ?? 0;
  const route_titles = [data.challenge.start.display_title, ...data.steps.map((step) => step.display_title)];
  const page_title = plain_title(route_titles[index] ?? data.challenge.start.display_title);
  const status_text =
    state?.phase === 'error' ? (state.message ?? 'Replay not available') : !state || state.phase === 'loading' ? 'Opening replay…' : state.phase === 'ended' ? 'Done' : state.playing ? 'Playing' : 'Paused';

  return (
    <>
      <RetroChrome
        label="Replay window"
        className="h-[calc(100dvh-25rem)] min-h-[26rem]"
        page_title={page_title}
        src={replay_game_url(data.attempt_id)}
        frame_ref={frame_ref}
        frame_title={`Replay of @${data.player.nickname} (classic view)`}
        status={
          <>
            <span className="wr_retro_status_cell">{status_text}</span>
            <span className="wr_retro_status_cell" data-testid="replay_status">
              Replay · @{data.player.nickname} · step {index}/{data.steps.length} · {format_clock(state?.position_ms ?? 0)}
            </span>
            <span className="wr_retro_status_cell wr_retro_status_hide_narrow">Target: {plain_title(data.challenge.target.display_title)}</span>
            <span className="wr_retro_status_cell wr_retro_status_hide_narrow">{state?.speed ?? 1}×</span>
            <span className="wr_retro_status_cell wr_retro_status_hide_narrow">Internet</span>
          </>
        }
      />
      <PlaybackBar data={data} state={state} send={send} />
    </>
  );
}

function SpoilerLocked({ message }: { message: string }) {
  const user = use_auth();
  // The server names the theme ("Finish today's video games daily…"); General otherwise.
  const lower = message.toLowerCase();
  const theme = theme_list.find((item) => item.id !== 'general' && lower.includes(item.label.toLowerCase()))?.id ?? 'general';
  return (
    <LayoutContainer width="narrow" gap={4}>
      <EmptyState>
        <EmptyStateMedia><Lock /></EmptyStateMedia>
        <EmptyStateTitle><h1>No spoilers before you play</h1></EmptyStateTitle>
        <EmptyStateDescription>
          {message.replace(/\.$/, '').replace(/'/g, '’')}. Practice races and past dailies are open to everyone.
        </EmptyStateDescription>
        <EmptyStateActions>
          <Button asChild><Link to={`/play/daily?theme=${theme}`}>Play today’s {theme === 'general' ? 'daily' : `${theme_catalog[theme].label.toLowerCase()} daily`}</Link></Button>
          {user ? null : <Button variant="outline" asChild><Link to={`/login?next=${encodeURIComponent(window.location.pathname)}`}>Log in</Link></Button>}
        </EmptyStateActions>
      </EmptyState>
    </LayoutContainer>
  );
}

export function ReplayPage() {
  const { attempt_id = '' } = useParams();
  const user = use_auth();
  // the viewer is part of the key: logging in (or finishing the daily) can unlock a replay
  const query = useQuery({ queryKey: ['replay', attempt_id, user?.user_id ?? null], queryFn: () => api_client.get_replay(attempt_id), retry: false });
  use_document_title(query.data ? `Replay of @${query.data.player.nickname}` : 'Replay');

  if (query.isLoading) {
    return (
      <LayoutContainer width="full" gap={4}>
        <Skeleton className="h-20 w-full max-w-xl" />
        <Skeleton className="h-[28rem] w-full" />
      </LayoutContainer>
    );
  }
  if (query.error instanceof api_error && query.error.status_code === 403) return <SpoilerLocked message={query.error.message || 'Finish today’s daily to watch today’s replays'} />;
  if (!query.data) {
    return (
      <LayoutContainer width="narrow" gap={4}>
        <EmptyState>
          <EmptyStateMedia><FilmStrip /></EmptyStateMedia>
          <EmptyStateTitle><h1>Replay not available</h1></EmptyStateTitle>
          <EmptyStateDescription>
            {query.error instanceof api_error && query.error.status_code === 404
              ? 'This race does not exist or is still running. Replays open as soon as a race is over'
              : error_message(query.error)}
          </EmptyStateDescription>
          <EmptyStateActions>
            <Button asChild><Link to="/leaderboards">Today’s runners</Link></Button>
          </EmptyStateActions>
        </EmptyState>
      </LayoutContainer>
    );
  }
  return (
    <LayoutContainer width="full" gap={4}>
      <ReplayHeader data={query.data} />
      <ReplayPlayer data={query.data} />
    </LayoutContainer>
  );
}
