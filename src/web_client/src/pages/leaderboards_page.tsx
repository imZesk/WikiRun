import { useSearchParams } from 'react-router';
import { Fire, ShieldStar, Trophy } from 'koala-icons';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from '@/components/ui/empty-state';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Ranking, RankingBar, RankingContent, RankingItem, RankingLabel, RankingList, RankingMeta, RankingRank, RankingValue } from '@/components/ui/ranking';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { player_card } from '../api/social_types';
import { CountryFlag, RegionFlag } from '../components/app/country_flag';
import { FinishersList } from '../components/app/finishers_list';
import { LoadError } from '../components/app/load_error';
import { PlayerAvatar } from '../components/app/player_avatar';
import { PlayerName } from '../components/app/player_name';
import { ReplayButton } from '../components/app/replay_button';
import { use_document_title } from '../hooks/use_document_title';
import { use_daily_leaderboard, use_streak_leaders, use_today_all, use_today_finishers, use_wins_leaders, use_xp_leaders } from '../hooks/use_social';
import { use_theme_choice } from '../hooks/use_theme_choice';
import { use_auth } from '../hooks/use_auth';
import { use_arena_leaderboard } from '../hooks/use_arena';
import { ArenaLeaderboard } from '../components/app/arena_parts';
import { ThemeTabs } from '../components/app/theme_tabs';
import { theme_catalog } from '../shared/themes';
import { format_number, plural } from '../shared/social_format';

interface board_row {
  card: player_card;
  rank: number;
  value: number;
  value_label: string;
  meta: string;
  /** Today's board: the attempt behind the row, to watch its replay. */
  attempt_id?: string;
}

function Board({ rows, loading, error, empty, tone }: { rows: board_row[]; loading: boolean; error?: unknown; empty: string; tone: 'brand' | 'warning' | 'success' | 'info' }) {
  if (loading) return <Skeleton className="h-96 w-full" />;
  if (!rows.length && error) return <LoadError title="Could not load this board" error={error} />;
  if (!rows.length) {
    return (
      <EmptyState>
        <EmptyStateTitle>Nothing here yet</EmptyStateTitle>
        <EmptyStateDescription>{empty}</EmptyStateDescription>
      </EmptyState>
    );
  }
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Ranking tone={tone}>
      <RankingList>
        {rows.map((row) => (
          <RankingItem key={row.card.user_id}>
            <RankingRank highlight={row.rank === 1}>{row.rank}</RankingRank>
            <PlayerAvatar size="sm" nickname={row.card.nickname} display_name={row.card.display_name} avatar_url={row.card.avatar_url} accent_color={row.card.accent_color} />
            <RankingContent>
              <RankingLabel>
                <span className="inline-flex items-center gap-1.5">
                  <PlayerName nickname={row.card.nickname} display_name={row.card.display_name} is_verified={row.card.is_verified} />
                  {row.card.region ? <RegionFlag code={row.card.region.code} label={row.card.region.name} size={10} /> : row.card.country ? <CountryFlag code={row.card.country.code} label={row.card.country.name} size={10} /> : null}
                </span>
              </RankingLabel>
              <RankingMeta>{row.meta}</RankingMeta>
              <RankingBar value={(row.value / top) * 100} />
            </RankingContent>
            <RankingValue>{row.value_label}</RankingValue>
            {row.attempt_id ? <ReplayButton attempt_id={row.attempt_id} label={`Watch ${row.card.display_name || row.card.nickname}’s replay`} /> : null}
          </RankingItem>
        ))}
      </RankingList>
    </Ranking>
  );
}

function RankedBoard() {
  const user = use_auth();
  const board = use_arena_leaderboard(50);
  if (board.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!board.data && board.isError) return <LoadError title="Could not load the ranked ladder" error={board.error} />;
  if (!board.data?.items.length) {
    return (
      <EmptyState>
        <EmptyStateTitle>Nothing here yet</EmptyStateTitle>
        <EmptyStateDescription>Players appear here after their five placement matches</EmptyStateDescription>
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <ArenaLeaderboard rows={board.data.items} highlight_nickname={user?.nickname} />
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldStar className="size-3.5" /> Ranked by rating after five placement matches. Featured players in the top 100 carry their position</p>
    </div>
  );
}

export function LeaderboardsPage() {
  const [search, set_search] = useSearchParams();
  const tab = search.get('tab') ?? 'today';
  const [theme, choose_theme] = use_theme_choice();
  const theme_label = theme_catalog[theme].label;
  use_document_title('Leaderboards');
  const daily = use_daily_leaderboard(theme);
  const finishers = use_today_finishers(theme);
  const streaks = use_streak_leaders();
  const xp = use_xp_leaders();
  const wins = use_wins_leaders();
  const today_all = use_today_all();
  const done = new Set((today_all.data?.items ?? []).filter((item) => item.my_status && item.my_status !== 'active').map((item) => item.theme));
  const cards = new Map((finishers.data?.items ?? []).map((item) => [item.nickname, item]));

  const today_rows: board_row[] = (daily.data?.items ?? []).map((item) => {
    const card = cards.get(item.nickname) ?? { user_id: item.nickname, nickname: item.nickname, display_name: null, avatar_url: null };
    return { card, rank: item.rank, value: item.score, value_label: `${item.score} pts`, meta: `${item.hops} clicks · ${Math.floor(item.elapsed_ms / 1000)} s`, attempt_id: item.attempt_id };
  });

  return (
    <LayoutContainer width="default" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Leaderboards</PageHeaderHeading>
          <PageHeaderDescription>Today’s fastest runners in each theme, the longest streaks, the most decorated players and the ranked ladder</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      <Tabs
        value={tab}
        onValueChange={(value) =>
          set_search(
            (previous) => {
              const params = new URLSearchParams(previous);
              params.set('tab', value);
              return params;
            },
            { replace: true },
          )
        }
        variant="segmented"
      >
        <TabsList className="max-w-xl">
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="streaks">Streaks</TabsTrigger>
          <TabsTrigger value="xp">XP</TabsTrigger>
          <TabsTrigger value="wins">Wins</TabsTrigger>
          <TabsTrigger value="ranked">Ranked</TabsTrigger>
        </TabsList>
        <TabsContent value="today" className="flex flex-col gap-4 pt-4">
          <ThemeTabs value={theme} on_change={(next) => (next === 'any' ? undefined : choose_theme(next))} done={done} label="Daily theme">
            <TabsContent value={theme} className="grid gap-6 pt-4 lg:grid-cols-[1fr_22rem]">
              <Board rows={today_rows} loading={daily.isLoading} error={daily.error} empty={`Nobody has reached today’s ${theme_label.toLowerCase()} target yet`} tone="brand" />
              <Card>
                <CardContent className="py-4">
                  <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 font-medium text-foreground"><Trophy className="size-4 text-muted-foreground" /> Everyone who finished</span>
                    {finishers.data ? <span className="tabular-nums text-muted-foreground">{finishers.data.total ?? finishers.data.items.length}</span> : null}
                  </div>
                  {finishers.isLoading ? (
                    <Skeleton className="h-64 w-full" />
                  ) : finishers.data?.items.length ? (
                    <FinishersList items={finishers.data.items} />
                  ) : (
                    <p className="py-2 text-sm text-muted-foreground">Nobody has finished the {theme_label.toLowerCase()} daily yet</p>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </ThemeTabs>
        </TabsContent>
        <TabsContent value="streaks" className="pt-4">
          <Board
            loading={streaks.isLoading}
            error={streaks.error}
            empty="No streaks yet. Finish two dailies in a row to appear here"
            tone="warning"
            rows={(streaks.data?.items ?? []).map((item, index) => ({ card: item, rank: item.rank ?? index + 1, value: item.current_daily_streak, value_label: `${item.current_daily_streak} d`, meta: `best ${plural(item.longest_daily_streak, 'day')}` }))}
          />
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Fire className="size-3.5" /> A streak counts consecutive UTC days with at least one finished daily, in any theme: reached the target or played the full 5 minutes</p>
        </TabsContent>
        <TabsContent value="xp" className="pt-4">
          <Board
            loading={xp.isLoading}
            error={xp.error}
            empty="No XP earned yet"
            tone="info"
            rows={(xp.data?.items ?? []).map((item, index) => ({ card: item, rank: item.rank ?? index + 1, value: item.xp, value_label: format_number(item.xp), meta: `level ${item.level}` }))}
          />
        </TabsContent>
        <TabsContent value="wins" className="pt-4">
          <Board
            loading={wins.isLoading}
            empty={wins.isError ? 'The wins board is not available on this server yet' : 'No wins yet'}
            tone="success"
            rows={(wins.data?.items ?? []).map((item, index) => {
              const value = item.wins ?? item.daily_won ?? 0;
              return { card: item, rank: item.rank ?? index + 1, value, value_label: format_number(value), meta: item.daily_won !== undefined ? `${plural(item.daily_won, 'daily', 'dailies')} won` : '' };
            })}
          />
        </TabsContent>
        <TabsContent value="ranked" className="pt-4">
          <RankedBoard />
        </TabsContent>
      </Tabs>
    </LayoutContainer>
  );
}
