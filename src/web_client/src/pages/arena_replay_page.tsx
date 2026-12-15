import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowCounterClockwise, ArrowRight, FilmStrip, Pause, Play } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateMedia, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { api_error, error_message } from '../api/api_client';
import type { article_summary } from '../api/api_types';
import type { arena_replay, arena_replay_player } from '../api/arena_types';
import { ArenaPlayerName, ResultBadge, wikibot_avatar_url } from '../components/app/arena_parts';
import { ArticleThumb } from '../components/app/article_thumb';
import { PlayerAvatar } from '../components/app/player_avatar';
import { ModeBadge } from '../components/app/race_badges';
import { AiTag } from '../components/app/rank_medal';
import { use_arena_replay } from '../hooks/use_arena';
import { use_document_title } from '../hooks/use_document_title';
import { lane_index_at } from '../shared/arena_state';
import { format_clock, format_long_date, plain_title } from '../shared/format_utils';
import { replay_speeds, type replay_speed } from '../shared/game_bridge';

function article_for(title: string, replay: arena_replay): article_summary {
  if (title === replay.start.title) return replay.start;
  if (title === replay.target.title) return replay.target;
  return { title, display_title: title, description: null, extract: null, thumbnail_url: null };
}

/** One player's lane: the article on screen at the shared clock, and their clicks (with WikiBot's reasons). */
function Lane({ player, replay, position_ms }: { player: arena_replay_player; replay: arena_replay; position_ms: number }) {
  const offsets = player.moves.map((move) => move.offset_ms);
  const index = lane_index_at(offsets, position_ms);
  const current_title = index === 0 ? replay.start.title : (player.moves[index - 1]?.to_title ?? replay.start.title);
  const current = article_for(current_title, replay);
  const arrived = current_title === replay.target.title;
  const active_ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    active_ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [index]);

  return (
    <Card data-testid="replay_lane">
      <CardHeader>
        <div className="flex items-center gap-3">
          <PlayerAvatar size="md" nickname={player.nickname} display_name={player.display_name} avatar_url={player.kind === 'bot' ? (player.avatar_url ?? wikibot_avatar_url) : player.avatar_url} />
          <div className="flex min-w-0 flex-1 flex-col">
            <CardTitle className="flex min-w-0 items-center gap-2"><ArenaPlayerName player={player} /></CardTitle>
            <span className="text-sm tabular-nums text-muted-foreground">{index} of {player.moves.length} {player.moves.length === 1 ? 'click' : 'clicks'}</span>
          </div>
          {player.result ? <ResultBadge result={player.result} /> : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className={cn('flex items-center gap-3 rounded-md p-3 ring-1 ring-inset transition-colors duration-base', arrived ? 'bg-success/10 ring-success/30' : 'bg-muted/50 ring-border')}>
          <ArticleThumb article={current} className="size-14" letter_class="text-xl" />
          <div className="flex min-w-0 flex-col">
            <span className="eyebrow">{arrived ? 'Reached the target' : index === 0 ? 'Start' : 'Reading'}</span>
            <span className="truncate font-medium text-foreground">{plain_title(current.display_title)}</span>
          </div>
        </div>
        <ol className="flex max-h-80 flex-col gap-1 overflow-y-auto pr-1" aria-label={`Clicks of ${player.display_name || player.nickname}`}>
          <li className={cn('flex gap-3 rounded-sm px-2 py-1.5 text-sm', index === 0 ? 'bg-muted text-foreground' : 'text-muted-foreground')} ref={index === 0 ? active_ref : undefined}>
            <span className="w-12 shrink-0 font-mono text-xs tabular-nums">0:00</span>
            <span>{plain_title(replay.start.display_title)}</span>
          </li>
          {player.moves.map((move, step) => {
            const reached = step < index;
            const is_current = step === index - 1;
            return (
              <li
                key={move.seq}
                ref={is_current ? active_ref : undefined}
                className={cn('flex gap-3 rounded-sm px-2 py-1.5 text-sm transition-colors duration-fast', is_current ? 'bg-muted text-foreground' : reached ? 'text-foreground' : 'text-muted-foreground/60')}
              >
                <span className="w-12 shrink-0 pt-px font-mono text-xs tabular-nums">{format_clock(move.offset_ms)}</span>
                <div className="flex min-w-0 flex-col">
                  <span className="flex items-center gap-1.5">
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{move.to_title}</span>
                  </span>
                  {player.kind === 'bot' && move.reason ? (
                    <span className={cn('text-xs', reached ? 'text-muted-foreground' : 'text-muted-foreground/50')}>WikiBot: {move.reason}</span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

/** A shared race clock for both lanes. */
function use_playback(duration_ms: number) {
  const [position, set_position] = useState(0);
  const [playing, set_playing] = useState(true);
  const [speed, set_speed] = useState<replay_speed>(2);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const at = performance.now();
      const step = (at - last) * speed;
      last = at;
      set_position((value) => {
        const next = Math.min(duration_ms, value + step);
        if (next >= duration_ms) set_playing(false);
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [playing, speed, duration_ms]);
  return { position, set_position, playing, set_playing, speed, set_speed };
}

function ReplayView({ replay }: { replay: arena_replay }) {
  const all_offsets = replay.players.flatMap((player) => player.moves.map((move) => move.offset_ms));
  const duration = Math.max(1000, ...all_offsets) + 1500;
  const playback = use_playback(duration);
  const marks = useMemo(() => [...new Set(all_offsets)].sort((left, right) => left - right), [replay]);
  const ended = playback.position >= duration;
  const lanes = [...replay.players].sort((left, right) => left.slot - right.slot);
  const has_bot = replay.players.some((player) => player.kind === 'bot');

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
          <div className="flex items-center gap-2">
            <Button
              iconOnly
              variant="primary"
              aria-label={playback.playing ? 'Pause' : ended ? 'Play again' : 'Play'}
              onClick={() => {
                if (ended) playback.set_position(0);
                playback.set_playing(!playback.playing || ended);
              }}
            >
              {playback.playing ? <Pause weight="bold" /> : <Play weight="bold" />}
            </Button>
            <Button iconOnly variant="outline" aria-label="Restart" onClick={() => { playback.set_position(0); playback.set_playing(true); }}>
              <ArrowCounterClockwise />
            </Button>
          </div>
          <span className="min-w-[6.5rem] font-mono text-sm text-foreground tabular-nums" aria-label="Race clock">
            {format_clock(playback.position)} <span className="text-muted-foreground">/ {format_clock(duration)}</span>
          </span>
          <div className="order-last flex min-w-full flex-1 items-center sm:order-none sm:min-w-[12rem]">
            <Slider
              aria-label="Replay position"
              size="sm"
              min={0}
              max={duration}
              step={100}
              value={[Math.min(playback.position, duration)]}
              marks={marks}
              tooltip
              formatValue={(value) => format_clock(value)}
              onValueChange={(value) => {
                playback.set_playing(false);
                playback.set_position(value[0] ?? 0);
              }}
            />
          </div>
          <ToggleGroup
            type="single"
            variant="segmented"
            size="sm"
            aria-label="Playback speed"
            value={String(playback.speed)}
            onValueChange={(value) => {
              const speed = Number(value) as replay_speed;
              if ((replay_speeds as readonly number[]).includes(speed)) playback.set_speed(speed);
            }}
          >
            {replay_speeds.map((speed) => (
              <ToggleGroupItem key={speed} value={String(speed)} className="tabular-nums">{speed}×</ToggleGroupItem>
            ))}
          </ToggleGroup>
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {lanes.map((player) => <Lane key={player.slot} player={player} replay={replay} position_ms={playback.position} />)}
      </div>
      {has_bot ? (
        <p className="text-xs text-muted-foreground">WikiBot is an AI opponent: a language model picks each link from the article it is on, with a simple fallback when it does not answer in time. Its reasons are shown only after the match</p>
      ) : null}
    </div>
  );
}

export function ArenaReplayPage() {
  const { match_id = '' } = useParams();
  const query = use_arena_replay(match_id);
  const data = query.data;
  const names = data?.players.map((player) => player.display_name || player.nickname) ?? [];
  use_document_title(data ? `Replay: ${names.join(' vs ')}` : 'Match replay');

  if (query.isLoading) {
    return (
      <LayoutContainer width="wide" gap={4}>
        <Skeleton className="h-20 w-full max-w-xl" />
        <Skeleton className="h-96 w-full" />
      </LayoutContainer>
    );
  }
  if (!data) {
    const running = query.error instanceof api_error && query.error.status_code === 409;
    return (
      <LayoutContainer width="narrow">
        <EmptyState>
          <EmptyStateMedia><FilmStrip /></EmptyStateMedia>
          <EmptyStateTitle><h1>Replay not available</h1></EmptyStateTitle>
          <EmptyStateDescription>{running ? 'The match is still running. Replays open as soon as it is over' : error_message(query.error)}</EmptyStateDescription>
          <EmptyStateActions><Button asChild><Link to="/arena">Back to ranked</Link></Button></EmptyStateActions>
        </EmptyState>
      </LayoutContainer>
    );
  }
  const date = data.starts_at.slice(0, 10);
  return (
    <LayoutContainer width="wide" gap={4}>
      <PageHeader>
        <PageHeaderContent>
          <div className="flex flex-wrap items-center gap-2">
            <ModeBadge mode="duel" />
            {data.kind === 'bot' ? <AiTag size="md" /> : null}
            <span className="text-sm text-muted-foreground">{format_long_date(date)}</span>
          </div>
          <PageHeaderHeading className="text-balance">
            {plain_title(data.start.display_title)} <ArrowRight className="inline size-6 align-[-0.1em] text-muted-foreground" aria-label="to" /> {plain_title(data.target.display_title)}
          </PageHeaderHeading>
          <PageHeaderDescription>{names.join(' vs ')}, on one clock</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      <ReplayView replay={data} />
    </LayoutContainer>
  );
}
