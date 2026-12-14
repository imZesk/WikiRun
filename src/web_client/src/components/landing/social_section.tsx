import { Link } from 'react-router';
import { Fire } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Section, SectionContainer } from '@/components/ui/section';
import { SectionHeader, SectionHeaderDescription, SectionHeaderHeading, SectionHeaderText } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatLabel, StatValue } from '@/components/ui/stat';
import { use_achievement_catalog, use_streak_leaders, use_today_finishers, use_xp_leaders } from '../../hooks/use_social';
import { CountryFlag, RegionFlag } from '../app/country_flag';
import { PlayerAvatar } from '../app/player_avatar';
import { PlayerName } from '../app/player_name';
import { SectionLabel } from './section_label';

function StreakBoard() {
  const leaders = use_streak_leaders();
  const items = (leaders.data?.items ?? []).slice(0, 5);
  return (
    <div className="rounded-2xl bg-card p-2 ring-1 ring-border">
      <div className="flex items-center justify-between gap-4 px-3 pt-2 pb-3 text-sm">
        <span className="font-medium text-foreground">Longest streaks right now</span>
        <Link to="/leaderboards" className="text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground">
          All boards
        </Link>
      </div>
      {leaders.isLoading ? (
        <Skeleton className="h-72 w-full rounded-lg" />
      ) : (
        <ol className="flex flex-col divide-y divide-border rounded-lg bg-background ring-1 ring-border">
          {items.map((item, index) => (
            <li key={item.user_id} className="flex items-center gap-3 px-4 py-3">
              <span className="w-4 shrink-0 text-sm tabular-nums text-muted-foreground">{item.rank ?? index + 1}</span>
              <PlayerAvatar size="sm" nickname={item.nickname} display_name={item.display_name} avatar_url={item.avatar_url} accent_color={item.accent_color} />
              <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                <PlayerName nickname={item.nickname} display_name={item.display_name} is_verified={item.is_verified} className="truncate" />
                {item.region ? (
                  <RegionFlag code={item.region.code} label={item.region.name} size={11} />
                ) : item.country ? (
                  <CountryFlag code={item.country.code} label={item.country.name} size={11} />
                ) : null}
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground">
                <Fire className="size-4 text-muted-foreground" aria-hidden="true" />
                {item.current_daily_streak}
                <span className="sr-only">-day streak</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// The counted band is adapted from Koala's stats-section-1: a ruled row of figures, here all live.
function LiveFigures() {
  const finishers = use_today_finishers();
  const leaders = use_streak_leaders();
  const xp = use_xp_leaders();
  const achievements = use_achievement_catalog();
  const figures = [
    { label: 'Finished today’s race', value: finishers.data?.items.length },
    { label: 'Longest live streak, in days', value: leaders.data?.items[0]?.current_daily_streak },
    { label: 'Highest level', value: xp.data?.items[0]?.level },
    { label: 'Achievements to unlock', value: achievements.data?.length },
  ].filter((figure) => typeof figure.value === 'number');
  if (!figures.length) return null;
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-border lg:grid-cols-4">
      {figures.map((figure) => (
        <Stat key={figure.label} density="comfortable" className="gap-1.5 rounded-none border-0 bg-background p-6 shadow-none ring-0 sm:p-8">
          <StatValue className="text-3xl font-semibold sm:text-4xl">{figure.value}</StatValue>
          <StatLabel>{figure.label}</StatLabel>
        </Stat>
      ))}
    </div>
  );
}

export function SocialSection() {
  return (
    <Section id="leaderboards" className="scroll-mt-4 border-t border-border">
      <SectionContainer width="default">
        <div className="grid items-start gap-12 lg:grid-cols-[1fr_26rem] lg:gap-16">
          <SectionHeader align="left">
            <SectionHeaderText>
              <SectionLabel>Streaks and leaderboards</SectionLabel>
              <SectionHeaderHeading className="max-w-xl">Come back tomorrow, and the day after</SectionHeaderHeading>
              <SectionHeaderDescription className="max-w-lg">
                Finish the daily on consecutive UTC days to grow your streak. Climb the boards for streaks, XP and wins, follow other runners, and watch any finished race step by step.
              </SectionHeaderDescription>
            </SectionHeaderText>
            <p className="max-w-lg text-sm text-muted-foreground">
              Replays of today’s race unlock once you have finished it yourself, so nobody spoils the route.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" asChild>
                <Link to="/leaderboards">Open the leaderboards</Link>
              </Button>
              <Button variant="ghost" asChild>
                <Link to="/players">Browse players</Link>
              </Button>
            </div>
          </SectionHeader>
          <StreakBoard />
        </div>
        <LiveFigures />
      </SectionContainer>
    </Section>
  );
}
