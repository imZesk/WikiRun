import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowRight, Flag, PlayCircle, Robot, ShieldStar } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogIcon, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, EmptyStateActions, EmptyStateDescription, EmptyStateMedia, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer, PageHeader, PageHeaderActions, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup, StatLabel, StatValue } from '@/components/ui/stat';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { api_error, error_message } from '../api/api_client';
import type { arena_match_state, arena_player_view } from '../api/arena_types';
import { ArenaPlayerName, DeltaText, OpponentHud, ProximityMeter, RankChange, ResultBadge, UnratedBadge, VersusCard } from '../components/app/arena_parts';
import { ArticleThumb } from '../components/app/article_thumb';
import { PlayerAvatar } from '../components/app/player_avatar';
import { ModeBadge, ThemeBadge } from '../components/app/race_badges';
import { AiTag, RankMedal } from '../components/app/rank_medal';
import { RetroChrome } from '../components/app/retro_window';
import { RouteTrail } from '../components/app/route_trail';
import { use_arena_invalidate, use_arena_match, use_forfeit, use_join_queue, use_now, use_play_bot } from '../hooks/use_arena';
import { use_document_title } from '../hooks/use_document_title';
import { use_game_bridge } from '../hooks/use_game_bridge';
import { ms_until, type clock_sample } from '../shared/arena_clock';
import { is_class_down, is_class_up, placement_matches, placement_text, rank_caption } from '../shared/arena_ranks';
import { bot_rated_per_day, countdown_seconds, match_phase, me_and_opponent, result_reason_text, result_title, unrated_note } from '../shared/arena_state';
import { format_countdown, plain_title } from '../shared/format_utils';
import { game_url, post_to_game } from '../shared/game_bridge';

function MatchArticles({ match }: { match: arena_match_state }) {
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
      <div className="flex items-center gap-3">
        <ArticleThumb article={match.start} className="size-12" letter_class="text-lg" />
        <div className="flex flex-col">
          <span className="eyebrow">Start</span>
          <span className="font-medium text-foreground">{plain_title(match.start.display_title)}</span>
        </div>
      </div>
      <ArrowRight className="size-5 rotate-90 text-muted-foreground sm:rotate-0" aria-label="to" />
      <div className="flex items-center gap-3">
        <ArticleThumb article={match.target} className="size-12" letter_class="text-lg" />
        <div className="flex flex-col">
          <span className="eyebrow">Target</span>
          <span className="font-medium text-foreground">{plain_title(match.target.display_title)}</span>
        </div>
      </div>
    </div>
  );
}

function VersusScreen({ match, clock, now }: { match: arena_match_state; clock: clock_sample | null; now: number }) {
  const { me, opponent } = me_and_opponent(match.players);
  const seconds = countdown_seconds(match.starts_at, clock, now);
  return (
    <Card>
      <CardContent className="flex flex-col gap-8 py-8">
        <div className="grid items-center gap-6 sm:grid-cols-[1fr_auto_1fr]">
          {me ? <VersusCard player={me} /> : <div />}
          <div className="flex flex-col items-center gap-1" aria-live="assertive">
            <span className="eyebrow">Starts in</span>
            <span className="font-heading text-7xl font-semibold leading-none tracking-tight text-foreground tabular-nums" data-testid="countdown">{Math.max(0, seconds)}</span>
            <span className="text-sm text-muted-foreground">vs</span>
          </div>
          {opponent ? <VersusCard player={opponent} align="end" /> : <div />}
        </div>
        <MatchArticles match={match} />
        <p className="text-center text-sm text-muted-foreground">
          Same articles, same clock. You will see their clicks and how close they are, not their route
          {opponent?.kind === 'bot'
            ? match.rated === false
              ? `. WikiBot is an AI. You have played today’s ${bot_rated_per_day} rated WikiBot matches, so this one is unrated`
              : '. WikiBot is an AI: this match counts for half the rating change'
            : ''}
        </p>
      </CardContent>
    </Card>
  );
}

function ForfeitDialog({ match, open, on_open_change }: { match: arena_match_state; open: boolean; on_open_change: (open: boolean) => void }) {
  const forfeit = use_forfeit(match.id);
  const against_bot = match.kind === 'bot';
  return (
    <Dialog open={open} onOpenChange={on_open_change}>
      <DialogContent>
        <DialogIcon><Flag /></DialogIcon>
        <DialogHeader>
          <DialogTitle>Forfeit this match</DialogTitle>
          <DialogDescription>
            It counts as a loss{against_bot ? ', at half weight against WikiBot' : ''}. Your opponent wins and the match ends for both of you
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Keep racing</Button>
          </DialogClose>
          <Button
            variant="destructive"
            loading={forfeit.isPending}
            onClick={() =>
              forfeit.mutate(undefined, {
                onSuccess: () => on_open_change(false),
                onError: (cause) => toast.error(error_message(cause)),
              })
            }
          >
            Forfeit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The retro game window in duel mode: the shell pushes the server-synced clock into it after every poll. */
function DuelWindow({ match, clock, remaining_ms, on_attempt_finished }: { match: arena_match_state; clock: clock_sample | null; remaining_ms: number; on_attempt_finished: () => void }) {
  const frame_ref = useRef<HTMLIFrameElement>(null);
  const navigate = useNavigate();
  const attempt_id = match.my_attempt_id ?? '';
  const state = use_game_bridge(frame_ref, attempt_id, { on_finished: on_attempt_finished, on_navigate: (path) => navigate(path) });
  const finished = match.status === 'finished';

  useEffect(() => {
    if (!state.ready) return;
    if (finished) {
      post_to_game(frame_ref.current?.contentWindow, { kind: 'arena_finished', result: match.result?.my_result ?? null });
      return;
    }
    post_to_game(frame_ref.current?.contentWindow, { kind: 'duel_clock', remaining_ms: ms_until(match.ends_at, clock) });
  }, [match.server_now, match.ends_at, match.result, finished, clock, state.ready]);

  return (
    <RetroChrome
      className="h-[calc(100dvh-17rem)] min-h-[32rem]"
      label="Ranked match window"
      page_title={state.current_title}
      src={game_url(attempt_id, match.id)}
      frame_ref={frame_ref}
      frame_title="WikiRun ranked match (classic view)"
      status={
        <>
          <span className="wr_retro_status_cell">{state.error ? state.error : finished ? 'Match over' : state.ready ? 'Done' : 'Opening page…'}</span>
          <span className="wr_retro_status_cell wr_retro_status_hide_narrow">Target: {plain_title(match.target.display_title)}</span>
          <span className="wr_retro_status_cell">Clicks: {state.hops}</span>
          <span className={cn('wr_retro_status_cell', remaining_ms <= 30000 && 'wr_retro_status_low')}>{format_countdown(remaining_ms)}</span>
          <span className="wr_retro_status_cell wr_retro_status_hide_narrow">Ranked match</span>
        </>
      }
    />
  );
}

function LiveMatch({ match, clock, now, refetch }: { match: arena_match_state; clock: clock_sample | null; now: number; refetch: () => void }) {
  const [forfeit_open, set_forfeit_open] = useState(false);
  const { me, opponent } = me_and_opponent(match.players);
  const remaining = ms_until(match.ends_at, clock, now);
  const finished = match.status === 'finished';
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardContent className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 py-3 md:grid-cols-[1fr_auto_1fr]">
          {opponent ? <OpponentHud player={opponent} /> : <div />}
          <div className="order-first col-span-2 flex flex-col items-center md:order-none md:col-span-1">
            <span className={cn('font-mono text-3xl font-semibold leading-none tabular-nums', remaining <= 30000 ? 'text-warning' : 'text-foreground')} data-testid="match_clock" aria-label="Time left">
              {format_countdown(remaining)}
            </span>
            <span className="mt-1 text-xs text-muted-foreground">to reach {plain_title(match.target.display_title)}</span>
          </div>
          <div className="flex items-center justify-end gap-3">
            {me ? (
              <div className="hidden flex-col items-end gap-0.5 sm:flex">
                <span className="text-xs tabular-nums text-muted-foreground">You · {me.clicks} {me.clicks === 1 ? 'click' : 'clicks'}</span>
                <ProximityMeter proximity={me.proximity} />
              </div>
            ) : null}
            <Button variant="outline" size="sm" disabled={finished} onClick={() => set_forfeit_open(true)}>
              <Flag /> Forfeit
            </Button>
          </div>
        </CardContent>
      </Card>
      {finished ? (
        <div className="rounded-md bg-muted px-4 py-2 text-sm text-foreground" role="status">
          Match over. Counting the result…
        </div>
      ) : null}
      {match.my_attempt_id ? (
        <DuelWindow match={match} clock={clock} remaining_ms={remaining} on_attempt_finished={refetch} />
      ) : (
        <p className="text-sm text-muted-foreground">You are watching this match</p>
      )}
      <ForfeitDialog match={match} open={forfeit_open} on_open_change={set_forfeit_open} />
    </div>
  );
}

function PlayerRouteCard({ player, titles, winner }: { player: arena_player_view; titles: string[]; winner: boolean }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <PlayerAvatar size="md" nickname={player.nickname} display_name={player.display_name} avatar_url={player.avatar_url} accent_color={player.accent} />
          <div className="flex min-w-0 flex-col">
            <CardTitle className="flex min-w-0 items-center gap-2">
              <ArenaPlayerName player={player} />
              {player.is_me ? <span className="text-sm font-normal text-muted-foreground">you</span> : null}
            </CardTitle>
            <CardDescription>
              {titles.length - 1} {titles.length - 1 === 1 ? 'click' : 'clicks'}
              {winner ? ' · winner' : player.proximity !== 'arrived' ? ` · ended ${player.proximity === 'far' ? 'far from the target' : player.proximity === 'one_click' ? '1 click away' : '2 clicks away'}` : ''}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <RouteTrail titles={titles} className="text-sm" />
      </CardContent>
    </Card>
  );
}

function ClassMoment({ match }: { match: arena_match_state }) {
  const result = match.result;
  // An unrated match (no contest, or WikiBot past the daily cap) moved nothing: no placement or class news.
  if (!result || result.rated === false) return null;
  const before = result.my_rank_before;
  const after = result.my_rank_after;
  let title: string | null = null;
  let text = '';
  if (after.placement_left > 0) {
    title = placement_text(after.placement_left);
    text = `${after.placement_left} more ${after.placement_left === 1 ? 'match' : 'matches'} until your class is revealed`;
  } else if (before.placement_left > 0) {
    title = `Placement complete: ${rank_caption(after)}`;
    text = 'Your class follows your rating from now on';
  } else if (is_class_up(before.rank_id, after.rank_id)) {
    title = `Promoted to ${rank_caption(after)}`;
    text = 'A new article class. Keep it by winning the next ones';
  } else if (is_class_down(before.rank_id, after.rank_id)) {
    title = `Back to ${rank_caption(after)}`;
    text = 'One good run brings it back';
  }
  if (!title) return null;
  return (
    <Card variant="outline" data-testid="class_moment">
      <CardContent className="flex items-center gap-4 py-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-md bg-muted ring-1 ring-inset ring-border">
          <RankMedal rank_id={after.rank_id} size={48} />
        </span>
        <div className="flex flex-col">
          <span className="font-heading text-lg font-semibold tracking-tight text-foreground">{title}</span>
          <span className="text-sm text-muted-foreground">{text}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function ResultScreen({ match }: { match: arena_match_state }) {
  const navigate = useNavigate();
  const join = use_join_queue();
  const bot = use_play_bot();
  const result = match.result;
  const { me, opponent } = me_and_opponent(match.players);
  const against_bot = opponent?.kind === 'bot';
  if (!result || !me || !opponent) {
    return (
      <EmptyState>
        <EmptyStateTitle>Match over</EmptyStateTitle>
        <EmptyStateDescription>The result is only shown to the two players</EmptyStateDescription>
        <EmptyStateActions><Button asChild><Link to={`/arena/replay/${encodeURIComponent(match.id)}`}>Watch replay</Link></Button></EmptyStateActions>
      </EmptyState>
    );
  }
  const routes = new Map(result.routes.map((route) => [route.slot, route.titles]));
  const unrated = unrated_note(result, against_bot);
  const play_again = (): void => {
    join.mutate(match.theme, {
      onSuccess: () => navigate('/arena'),
      onError: (cause) => toast.error(error_message(cause)),
    });
  };
  const rematch_bot = (): void => {
    bot.mutate(match.theme, {
      onSuccess: (next) => navigate(`/arena/match/${encodeURIComponent(next.id)}`),
      onError: (cause) => toast.error(error_message(cause)),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        <PageHeaderContent>
          <div className="flex flex-wrap items-center gap-2">
            <ResultBadge result={result.my_result} reason={result.reason} size="md" />
            {result.rated === false && result.reason !== 'cancelled' ? <UnratedBadge size="md" /> : null}
            <ModeBadge mode="duel" />
            {against_bot ? <AiTag size="md" /> : null}
            {match.theme ? <ThemeBadge theme={match.theme} /> : null}
          </div>
          <PageHeaderHeading>{result_title(result.my_result, result.reason, against_bot)}</PageHeaderHeading>
          <PageHeaderDescription>{result_reason_text(result.reason, result.my_result)}</PageHeaderDescription>
        </PageHeaderContent>
        <PageHeaderActions stretch>
          <Button variant="outline" asChild><Link to={`/arena/replay/${encodeURIComponent(match.id)}`}><PlayCircle /> Watch replay</Link></Button>
          {against_bot ? <Button variant="outline" loading={bot.isPending} onClick={rematch_bot}><Robot /> Rematch WikiBot</Button> : null}
          <Button loading={join.isPending} onClick={play_again}>Play again <ArrowRight /></Button>
        </PageHeaderActions>
      </PageHeader>

      <StatGroup columns={3}>
        <Stat>
          <StatLabel>Rating</StatLabel>
          {unrated ? (
            <>
              <StatValue className="text-muted-foreground">Not rated</StatValue>
              <span className="mt-1 text-xs text-muted-foreground">{unrated}</span>
            </>
          ) : result.my_rank_after.placement_left > 0 ? (
            <>
              <StatValue className="text-muted-foreground">Placement</StatValue>
              <span className="mt-1 text-xs text-muted-foreground">
                {placement_matches - result.my_rank_after.placement_left} of {placement_matches} played · your rating shows after the last one
              </span>
            </>
          ) : result.my_rank_before.placement_left > 0 ? (
            <>
              <StatValue className="tabular-nums">{result.my_rank_after.display_rating}</StatValue>
              <span className="mt-1 text-xs text-muted-foreground">Placement done · starting rating</span>
            </>
          ) : (
            <>
              <StatValue><DeltaText delta={result.my_delta} /></StatValue>
              {against_bot ? <span className="mt-1 text-xs text-muted-foreground">Half weight against an AI</span> : null}
            </>
          )}
        </Stat>
        <Stat>
          <StatLabel>Clicks</StatLabel>
          <StatValue>
            {me.clicks} <span className="text-base text-muted-foreground">vs {opponent.clicks}</span>
          </StatValue>
          {match.shortest_hops ? <span className="mt-1 text-xs text-muted-foreground">A short route takes {match.shortest_hops}</span> : null}
        </Stat>
        <Stat>
          <StatLabel>Rank</StatLabel>
          <div className="mt-2"><RankChange before={result.my_rank_before} after={result.my_rank_after} /></div>
        </Stat>
      </StatGroup>

      <ClassMoment match={match} />

      <div className="grid gap-4 md:grid-cols-2" data-testid="routes_side_by_side">
        <PlayerRouteCard player={me} titles={routes.get(me.slot) ?? [match.start.title]} winner={result.winner_slot === me.slot} />
        <PlayerRouteCard player={opponent} titles={routes.get(opponent.slot) ?? [match.start.title]} winner={result.winner_slot === opponent.slot} />
      </div>
      <Card variant="outline">
        <CardContent className="py-5"><MatchArticles match={match} /></CardContent>
      </Card>
    </div>
  );
}

export function ArenaMatchPage() {
  const { match_id = '' } = useParams();
  // Keyed by match: a WikiBot rematch navigates to a new id on the same route, and must not inherit the
  // previous match's seen_live / show_result.
  return <ArenaMatchView key={match_id} match_id={match_id} />;
}

function ArenaMatchView({ match_id }: { match_id: string }) {
  const match = use_arena_match(match_id);
  const data = match.data;
  const finished = data?.status === 'finished';
  const now = use_now(250, !finished);
  const phase = data ? match_phase(data, match.clock, now) : null;
  const invalidate = use_arena_invalidate();
  const seen_live = useRef(false);
  const [show_result, set_show_result] = useState(false);
  use_document_title(phase === 'finished' ? 'Match result' : 'Ranked match');

  if (phase === 'live') seen_live.current = true;

  useEffect(() => {
    if (phase !== 'finished') return;
    invalidate();
    // A short beat on the game window ("Match over") when the match ended while you were racing.
    if (!seen_live.current) {
      set_show_result(true);
      return;
    }
    const id = window.setTimeout(() => set_show_result(true), 1500);
    return () => window.clearTimeout(id);
  }, [phase]);

  if (match.is_loading) {
    return (
      <LayoutContainer width="wide" gap={4}>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-[28rem] w-full" />
      </LayoutContainer>
    );
  }
  if (!data) {
    const missing = match.error instanceof api_error && (match.error.status_code === 404 || match.error.status_code === 403);
    return (
      <LayoutContainer width="narrow">
        <EmptyState>
          <EmptyStateMedia><ShieldStar /></EmptyStateMedia>
          <EmptyStateTitle><h1>{missing ? 'Match not found' : 'Match not available'}</h1></EmptyStateTitle>
          <EmptyStateDescription>{missing ? 'This match does not exist or you are not one of its players' : error_message(match.error)}</EmptyStateDescription>
          <EmptyStateActions><Button asChild><Link to="/arena">Back to ranked</Link></Button></EmptyStateActions>
        </EmptyState>
      </LayoutContainer>
    );
  }

  return (
    <LayoutContainer width="wide" gap={4}>
      {phase === 'countdown' ? (
        <VersusScreen match={data} clock={match.clock} now={now} />
      ) : phase === 'finished' && show_result ? (
        <ResultScreen match={data} />
      ) : (
        <LiveMatch match={data} clock={match.clock} now={now} refetch={match.refetch} />
      )}
    </LayoutContainer>
  );
}
