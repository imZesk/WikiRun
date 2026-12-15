// Building blocks of the ranked arena screens: proximity meter, player cards, rank card,
// leaderboard and history lists. WikiBot is always shown with its AI tag.
import { Link } from 'react-router';
import { ArrowRight, CursorClick, Equals, Minus, Plus, Prohibit } from 'koala-icons';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Ranking, RankingContent, RankingItem, RankingLabel, RankingList, RankingMeta, RankingRank, RankingValue } from '@/components/ui/ranking';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { arena_history_row, arena_leaderboard_row, arena_player_view, arena_profile, arena_proximity, arena_rank_view, arena_result, arena_result_reason } from '../../api/arena_types';
import { format_delta, placement_matches, progress_to_next, rank_caption } from '../../shared/arena_ranks';
import { proximity_label, proximity_steps, result_short } from '../../shared/arena_state';
import { relative_time } from '../../shared/social_format';
import { CountryFlag } from './country_flag';
import { PlayerAvatar } from './player_avatar';
import { AiTag, RankBadge, RankMedal } from './rank_medal';

export const wikibot_avatar_url = '/images/wikibot.svg';

/** Three segments: far, 2 clicks away, 1 click away (all three filled once arrived). */
export function ProximityMeter({ proximity, className }: { proximity: arena_proximity; className?: string }) {
  const steps = proximity_steps(proximity);
  const label = proximity_label(proximity);
  return (
    <div className={cn('flex items-center gap-2', className)} data-testid="proximity_meter" data-proximity={proximity}>
      <span className="flex gap-0.5" role="img" aria-label={`Distance to the target: ${label}`}>
        {[1, 2, 3].map((segment) => (
          <span
            key={segment}
            className={cn(
              'h-2 w-5 rounded-[2px] transition-colors duration-base',
              segment <= steps ? (proximity === 'arrived' ? 'bg-success' : steps === 3 ? 'bg-warning' : 'bg-foreground/70') : 'bg-muted',
            )}
          />
        ))}
      </span>
      <span className="text-xs tabular-nums text-muted-foreground" aria-hidden="true">{label}</span>
    </div>
  );
}

function player_avatar_props(player: Pick<arena_player_view, 'kind' | 'nickname' | 'display_name' | 'avatar_url' | 'accent'>) {
  return {
    nickname: player.nickname,
    display_name: player.display_name,
    avatar_url: player.kind === 'bot' ? (player.avatar_url ?? wikibot_avatar_url) : player.avatar_url,
    accent_color: player.accent,
  };
}

export function ArenaPlayerName({ player, link = true, className }: { player: Pick<arena_player_view, 'kind' | 'nickname' | 'display_name'>; link?: boolean; className?: string }) {
  const name = player.display_name || player.nickname;
  if (player.kind === 'bot') {
    return (
      <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
        <span className="truncate font-medium text-foreground">{name}</span>
        <AiTag />
      </span>
    );
  }
  return link ? (
    <Link to={`/u/${encodeURIComponent(player.nickname)}`} className={cn('truncate font-medium text-foreground hover:underline', className)}>{name}</Link>
  ) : (
    <span className={cn('truncate font-medium text-foreground', className)}>{name}</span>
  );
}

/** Big card of the versus screen. */
export function VersusCard({ player, align = 'start' }: { player: arena_player_view; align?: 'start' | 'end' }) {
  return (
    <div className={cn('flex min-w-0 flex-col items-center gap-3 text-center sm:items-start sm:text-start', align === 'end' && 'sm:items-end sm:text-end')} data-testid="versus_card">
      <PlayerAvatar size="xl" {...player_avatar_props(player)} className="!size-20 rounded-lg text-xl sm:!size-24" />
      <div className={cn('flex min-w-0 flex-col items-center gap-1 sm:items-start', align === 'end' && 'sm:items-end')}>
        <ArenaPlayerName player={player} link={false} className="text-lg" />
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          {player.country ? <CountryFlag code={player.country} label={player.country} size={11} /> : null}
          {player.kind === 'bot' ? 'Language-model opponent' : `@${player.nickname}`}
          {player.is_me ? ' · you' : ''}
        </span>
      </div>
      <RankBadge rank={player.rank} size="lg" show_rating />
    </div>
  );
}

/** Compact HUD above the game window: who you race, their clicks and how close they are. */
export function OpponentHud({ player, className }: { player: arena_player_view; className?: string }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)} data-testid="opponent_hud">
      <PlayerAvatar size="md" {...player_avatar_props(player)} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <ArenaPlayerName player={player} link={false} />
          <RankBadge rank={player.rank} size="sm" className="hidden md:inline-flex" />
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
            <CursorClick className="size-3.5" aria-hidden="true" />
            {player.clicks} {player.clicks === 1 ? 'click' : 'clicks'}
          </span>
          <ProximityMeter proximity={player.proximity} />
        </div>
      </div>
    </div>
  );
}

/** Win / loss / draw; a no contest (reason 'cancelled') reads as such, never as a draw. */
export function ResultBadge({ result, reason, size = 'sm' }: { result: arena_result; reason?: arena_result_reason | null; size?: 'sm' | 'md' | 'lg' }) {
  if (reason === 'cancelled') {
    return (
      <Badge variant="default" appearance="modern" size={size}>
        <Prohibit /> No contest
      </Badge>
    );
  }
  const Icon = result === 'win' ? Plus : result === 'loss' ? Minus : Equals;
  return (
    <Badge variant={result === 'win' ? 'success' : result === 'loss' ? 'destructive' : 'default'} appearance="modern" size={size}>
      <Icon /> {result_short(result)}
    </Badge>
  );
}

/** A match that moves no rating (WikiBot past the daily cap). */
export function UnratedBadge({ size = 'sm' }: { size?: 'sm' | 'md' | 'lg' }) {
  return (
    <Badge variant="default" appearance="modern" size={size}>
      Unrated
    </Badge>
  );
}

export function DeltaText({ delta, className }: { delta: number; className?: string }) {
  return (
    <span className={cn('tabular-nums', delta > 0 ? 'text-success-strong' : delta < 0 ? 'text-destructive' : 'text-muted-foreground', className)}>{format_delta(delta)}</span>
  );
}

/** My rank card: medal, class, rating, progress to the next class, record. */
export function RankCard({ profile, compact = false }: { profile: arena_profile; compact?: boolean }) {
  const rank = profile.rank;
  const placing = rank.placement_left > 0;
  const progress = progress_to_next(rank.display_rating);
  return (
    <div className="flex flex-col gap-4" data-testid="rank_card">
      <div className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-md bg-muted ring-1 ring-inset ring-border">
          <RankMedal rank_id={rank.rank_id} size={48} />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="font-heading text-2xl font-semibold tracking-tight text-foreground">{placing ? 'Unranked' : rank_caption(rank)}</span>
          <span className="text-sm tabular-nums text-muted-foreground">
            {placing ? `${rank_caption(rank)} · your class shows after ${placement_matches} matches` : `Rating ${rank.display_rating} · best ${profile.best_display_rating}`}
          </span>
        </div>
      </div>
      {placing ? (
        <Progress value={placement_matches - rank.placement_left} max={placement_matches} size="sm" tone="brand" aria-label="Placement matches played" />
      ) : progress.next ? (
        <div className="flex flex-col gap-1.5">
          <Progress value={progress.percent} size="sm" tone="brand" aria-label={`Progress to ${progress.next.label}`} />
          <span className="text-xs tabular-nums text-muted-foreground">{progress.points_to_next} to {progress.next.label}</span>
        </div>
      ) : (
        <span className="text-xs text-muted-foreground">Top class. Stay in the top 100 to keep your position number</span>
      )}
      {compact ? null : (
        <div className="flex items-center justify-between gap-3 text-sm">
          <dl className="flex gap-4 tabular-nums">
            <div><dt className="text-xs text-muted-foreground">Won</dt><dd className="font-semibold text-foreground">{profile.wins}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Lost</dt><dd className="font-semibold text-foreground">{profile.losses}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Drawn</dt><dd className="font-semibold text-foreground">{profile.draws}</dd></div>
          </dl>
          <RecentForm recent={profile.recent.slice(0, 5)} />
        </div>
      )}
    </div>
  );
}

/** The last few results as small squares (newest first). */
export function RecentForm({ recent }: { recent: arena_result[] }) {
  if (!recent.length) return null;
  return (
    <ol className="flex gap-1" aria-label="Recent results, newest first">
      {recent.map((result, index) => (
        <li key={index}>
          <Tooltip content={result_short(result)}>
            <span
              tabIndex={0}
              className={cn(
                'grid size-5 place-items-center rounded-[4px] text-[10px] font-semibold',
                result === 'win' ? 'bg-success/15 text-success-strong' : result === 'loss' ? 'bg-destructive/15 text-destructive' : 'bg-muted text-muted-foreground',
              )}
            >
              {result === 'win' ? 'W' : result === 'loss' ? 'L' : 'D'}
            </span>
          </Tooltip>
        </li>
      ))}
    </ol>
  );
}

export function ArenaLeaderboard({ rows, highlight_nickname, compact = false }: { rows: arena_leaderboard_row[]; highlight_nickname?: string | null; compact?: boolean }) {
  return (
    <Ranking tone="brand">
      <RankingList>
        {rows.map((row) => (
          <RankingItem key={row.nickname} className={cn(highlight_nickname && row.nickname.toLowerCase() === highlight_nickname.toLowerCase() && 'bg-muted/60')}>
            <RankingRank highlight={row.position === 1}>{row.position}</RankingRank>
            <PlayerAvatar size="sm" nickname={row.nickname} display_name={row.display_name} avatar_url={row.avatar_url} accent_color={row.accent} />
            <RankingContent>
              <RankingLabel>
                <span className="inline-flex items-center gap-1.5">
                  <Link to={`/u/${encodeURIComponent(row.nickname)}`} className="hover:underline">{row.display_name || row.nickname}</Link>
                  {row.country ? <CountryFlag code={row.country} label={row.country} size={10} /> : null}
                </span>
              </RankingLabel>
              <RankingMeta>
                <span className="inline-flex items-center gap-1.5">
                  <RankMedal rank_id={row.rank.rank_id} size={16} />
                  {rank_caption(row.rank)}{compact ? '' : ` · ${row.wins} of ${row.games} won`}
                </span>
              </RankingMeta>
            </RankingContent>
            <RankingValue>{row.rank.display_rating}</RankingValue>
          </RankingItem>
        ))}
      </RankingList>
    </Ranking>
  );
}

export function ArenaHistoryList({ rows, className }: { rows: arena_history_row[]; className?: string }) {
  return (
    <ul className={cn('flex flex-col divide-y divide-border', className)} data-testid="arena_history">
      {rows.map((row) => (
        <li key={row.match_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
          <ResultBadge result={row.result} reason={row.reason} />
          <PlayerAvatar size="sm" nickname={row.opponent.nickname} display_name={row.opponent.display_name} avatar_url={row.opponent.kind === 'bot' ? (row.opponent.avatar_url ?? wikibot_avatar_url) : row.opponent.avatar_url} />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="text-muted-foreground">vs</span>
              <ArenaPlayerName player={row.opponent} />
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {row.start_title} <ArrowRight className="inline size-3" aria-label="to" /> {row.target_title} · {row.clicks}–{row.opponent_clicks} clicks · {relative_time(row.finished_at)}
            </span>
          </div>
          {row.rated === false ? (
            <span className="text-right text-xs text-muted-foreground">{row.reason === 'cancelled' ? 'No contest' : 'Unrated'}</span>
          ) : row.placement ? (
            <span className="text-right text-xs text-muted-foreground">Placement</span>
          ) : (
            <DeltaText delta={row.delta} className="w-10 text-right text-sm font-semibold" />
          )}
          <Link
            to={`/arena/replay/${encodeURIComponent(row.match_id)}`}
            className="rounded-sm px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Replay
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Rank before → after on the result screen. */
export function RankChange({ before, after }: { before: arena_rank_view; after: arena_rank_view }) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="rank_change">
      <RankBadge rank={before} size="lg" show_rating />
      <ArrowRight className="size-4 text-muted-foreground" aria-label="to" />
      <RankBadge rank={after} size="lg" show_rating />
    </div>
  );
}
