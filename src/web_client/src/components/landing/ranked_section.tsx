import { Link } from 'react-router';
import { MedalScatter, landing_scatter } from './medal_scatter';
import { Button } from '@/components/ui/button';
import { Section, SectionContainer } from '@/components/ui/section';
import { SectionHeader, SectionHeaderDescription, SectionHeaderHeading, SectionHeaderText } from '@/components/ui/section-header';
import { use_auth } from '../../hooks/use_auth';
import { arena_rank_table } from '../../shared/arena_ranks';
import { RankMedal } from '../app/rank_medal';
import { SectionLabel } from './section_label';

/** The seven classes, Featured on top, each with the display rating it starts at. */
function RankLadder() {
  const classes = [...arena_rank_table].reverse();
  return (
    <ol aria-label="Ranked classes, highest first" className="flex flex-col divide-y divide-border rounded-2xl bg-card ring-1 ring-border">
      {classes.map((entry, index) => {
        const next = classes[index - 1];
        return (
          <li key={entry.rank_id} className="flex items-center gap-4 px-5 py-3">
            <RankMedal rank_id={entry.rank_id} size={32} />
            <span className="flex-1 text-sm font-medium text-foreground">{entry.label}</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {next ? `${entry.min_display_rating}–${next.min_display_rating - 1}` : `${entry.min_display_rating}+`}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function RankedSection() {
  const user = use_auth();
  return (
    <Section id="ranked" className="relative scroll-mt-4">
      <MedalScatter medals={landing_scatter.ranked} />
      <SectionContainer width="default">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_22rem] lg:gap-16">
          <SectionHeader align="left">
            <SectionHeaderText>
              <SectionLabel>Ranked</SectionLabel>
              <SectionHeaderHeading className="max-w-xl">One on one, graded like an article</SectionHeaderHeading>
              <SectionHeaderDescription className="max-w-lg">
                Race another runner on the same pair of articles and the same five-minute clock. You see their clicks and how close they are, never their route. Five placement matches, then climb Wikipedia’s quality scale from Stub to Featured.
              </SectionHeaderDescription>
            </SectionHeaderText>
            <p className="max-w-lg text-sm text-muted-foreground">
              Nobody around? WikiBot, an AI that reads the article and picks real links, takes the other side for half the rating.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" asChild>
                <Link to={user ? '/arena' : '/register'}>Play ranked</Link>
              </Button>
              <Button variant="ghost" asChild>
                <Link to="/leaderboards?tab=ranked">Top players</Link>
              </Button>
            </div>
          </SectionHeader>
          <RankLadder />
        </div>
      </SectionContainer>
    </Section>
  );
}
