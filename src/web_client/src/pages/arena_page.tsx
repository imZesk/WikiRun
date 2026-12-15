import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Clock, CursorClick, Robot, ShieldStar, Target, UsersThree } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { error_message } from '../api/api_client';
import { ArenaHistoryList, ArenaLeaderboard, RankCard, wikibot_avatar_url } from '../components/app/arena_parts';
import { PlayerAvatar } from '../components/app/player_avatar';
import { AiTag } from '../components/app/rank_medal';
import { use_auth } from '../hooks/use_auth';
import {
  use_arena_history,
  use_arena_leaderboard,
  use_arena_me,
  use_arena_queue,
  use_join_queue,
  use_leave_queue,
  use_leave_queue_on_exit,
  use_now,
  use_play_bot,
} from '../hooks/use_arena';
import { use_document_title } from '../hooks/use_document_title';
import { bot_rated_per_day, shows_bot_offer, waited_seconds } from '../shared/arena_state';
import { format_clock } from '../shared/format_utils';
import { is_theme_id, theme_list } from '../shared/themes';

const theme_storage_key = 'wikirun_arena_theme';

function read_arena_theme(): string {
  try {
    const value = window.localStorage.getItem(theme_storage_key);
    return is_theme_id(value) ? value : 'any';
  } catch {
    return 'any';
  }
}

function save_arena_theme(value: string): void {
  try {
    window.localStorage.setItem(theme_storage_key, value);
  } catch {
    /* not remembered */
  }
}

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

function ArenaRules() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Rule icon={<Target />} title="Same race, same clock" text="Both players get the same start and target. First to reach it wins." />
      <Rule icon={<CursorClick />} title="Half-blind" text="You see your opponent’s clicks and how close they are, never their route." />
      <Rule icon={<Clock />} title="Five minutes" text="At the bell, the one closer to the target wins, then the one with fewer clicks." />
      <Rule icon={<ShieldStar />} title="Article classes" text="Five placement matches, then climb from Stub to Featured. No hints in ranked." />
    </div>
  );
}

function ThemeSelect({ value, on_change, disabled }: { value: string; on_change: (value: string) => void; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={on_change} disabled={disabled}>
      <SelectTrigger className="w-full sm:w-56" aria-label="Theme of the match">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="any">Any theme</SelectItem>
        {theme_list.map((theme) => {
          const Icon = theme.icon;
          return (
            <SelectItem key={theme.id} value={theme.id}>
              <span className="flex items-center gap-2"><Icon /> {theme.label}</span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function FindMatchCard() {
  const navigate = useNavigate();
  const [theme, set_theme] = useState(read_arena_theme);
  const queue = use_arena_queue(true);
  const join = use_join_queue();
  const leave = use_leave_queue();
  const bot = use_play_bot();
  const state = queue.data;
  const searching = state?.status === 'searching';
  const now = use_now(500, searching);
  const waited = waited_seconds(state, now);
  const offer = shows_bot_offer(state, waited);
  // Fresh = answered (or set by joining) since this card mounted, never a leftover cache entry.
  const fresh = queue.isFetchedAfterMount;
  use_leave_queue_on_exit(searching);

  useEffect(() => {
    if (fresh && state?.status === 'matched' && state.match_id) navigate(`/arena/match/${encodeURIComponent(state.match_id)}`);
  }, [fresh, state?.status, state?.match_id, navigate]);

  const find = (): void => {
    join.mutate(theme === 'any' ? null : theme, {
      onSuccess: () => void queue.refetch(),
      onError: (cause) => toast.error(error_message(cause)),
    });
  };
  const play_bot = (): void => {
    bot.mutate(theme === 'any' ? null : theme, {
      onSuccess: (match) => navigate(`/arena/match/${encodeURIComponent(match.id)}`),
      onError: (cause) => toast.error(error_message(cause)),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-5 py-6">
          {searching ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center" aria-live="polite">
              <span className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-foreground">
                <Spinner />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-heading text-xl font-semibold tracking-tight text-foreground">Looking for an opponent</span>
                <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                  <span className="font-mono tabular-nums text-foreground">{format_clock(waited * 1000)}</span>
                  <span className="inline-flex items-center gap-1"><UsersThree className="size-4" aria-hidden="true" /> {state?.players_searching ?? 1} {state?.players_searching === 1 ? 'player' : 'players'} searching</span>
                </span>
              </div>
              <Button variant="outline" loading={leave.isPending} onClick={() => leave.mutate()}>Cancel</Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <span className="font-heading text-xl font-semibold tracking-tight text-foreground">Race someone at your level</span>
                <span className="text-sm text-muted-foreground">A random verified pair of articles. The match starts five seconds after you are paired</span>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <ThemeSelect
                  value={theme}
                  on_change={(value) => {
                    set_theme(value);
                    save_arena_theme(value);
                  }}
                />
                <Button size="lg" loading={join.isPending || queue.isLoading} onClick={find}>
                  Find a match <ArrowRight />
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      {offer ? (
        <Card variant="outline" data-testid="bot_offer">
          <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center">
            <PlayerAvatar size="lg" nickname="wikibot" display_name="WikiBot" avatar_url={wikibot_avatar_url} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">Nobody around right now <AiTag /></span>
              <span className="text-sm text-muted-foreground">Play WikiBot instead. It is an AI that picks real links. It counts for half the rating change, up to {bot_rated_per_day} rated matches a day, and a win there never lifts you into Good article</span>
            </div>
            <Button variant="secondary" loading={bot.isPending} onClick={play_bot}><Robot /> Play WikiBot</Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function MyRankCard() {
  const me = use_arena_me();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your rank</CardTitle>
      </CardHeader>
      <CardContent>
        {me.isLoading ? <Skeleton className="h-36 w-full" /> : me.data ? <RankCard profile={me.data} /> : <p className="text-sm text-muted-foreground">{error_message(me.error)}</p>}
      </CardContent>
    </Card>
  );
}

function TopTen() {
  const user = use_auth();
  const board = use_arena_leaderboard(10);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Top players</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild><Link to="/leaderboards?tab=ranked">All</Link></Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {board.isLoading ? (
          <Skeleton className="h-72 w-full" />
        ) : board.data?.items.length ? (
          <ArenaLeaderboard rows={board.data.items.slice(0, 10)} highlight_nickname={user?.nickname} compact />
        ) : (
          <p className="text-sm text-muted-foreground">{board.isError ? error_message(board.error) : 'Nobody has finished their placement matches yet'}</p>
        )}
      </CardContent>
    </Card>
  );
}

function RecentMatches({ nickname }: { nickname: string }) {
  const history = use_arena_history(nickname, 8);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your recent matches</CardTitle>
        <CardDescription>Replays show both routes side by side</CardDescription>
      </CardHeader>
      <CardContent>
        {history.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : history.data?.items.length ? (
          <ArenaHistoryList rows={history.data.items} />
        ) : (
          <p className="text-sm text-muted-foreground">No ranked matches yet. Your first five are placement matches</p>
        )}
      </CardContent>
    </Card>
  );
}

export function ArenaPage() {
  const user = use_auth();
  use_document_title('Ranked');
  return (
    <LayoutContainer width="wide" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Ranked</PageHeaderHeading>
          <PageHeaderDescription>One against one on the same pair of articles. Climb Wikipedia’s quality scale from Stub to Featured</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {user ? (
            <FindMatchCard />
          ) : (
            <Card>
              <CardContent className="flex flex-col gap-3 py-6 sm:flex-row sm:items-center">
                <span className="flex-1 text-sm text-muted-foreground">Log in to play ranked matches and get your class</span>
                <Button asChild><Link to="/login?next=%2Farena">Log in</Link></Button>
              </CardContent>
            </Card>
          )}
          {user ? <RecentMatches nickname={user.nickname} /> : null}
          <ArenaRules />
        </div>
        <aside className="flex flex-col gap-6">
          {user ? <MyRankCard /> : null}
          <TopTen />
        </aside>
      </div>
    </LayoutContainer>
  );
}
