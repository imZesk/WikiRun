import { Link } from 'react-router';
import { MedalScatter, landing_scatter } from './medal_scatter';
import { Button } from '@/components/ui/button';
import { Section, SectionContainer } from '@/components/ui/section';
import { SectionHeader, SectionHeaderActions, SectionHeaderDescription, SectionHeaderHeading, SectionHeaderText } from '@/components/ui/section-header';
import { use_auth } from '../../hooks/use_auth';
import { use_today_challenge } from '../../hooks/use_social';
import { use_next_race_countdown } from './landing_data';
import { play_target } from './landing_nav';

// Adapted from Koala's cta-section-7: an oversized typographic statement with no surface at all.
export function ClosingCta() {
  const user = use_auth();
  const today = use_today_challenge();
  const countdown = use_next_race_countdown();
  const heading = today.data
    ? `${today.data.start.display_title} to ${today.data.target.display_title}. Your move`
    : 'Today’s race is waiting';
  return (
    <Section className="relative">
      <MedalScatter medals={landing_scatter.cta} />
      <SectionContainer width="default">
        <SectionHeader align="center" size="lg" className="mx-auto max-w-3xl">
          <SectionHeaderText>
            <SectionHeaderHeading className="font-semibold">{heading}</SectionHeaderHeading>
            <SectionHeaderDescription>
              {user ? 'Your streak is one race away.' : 'Create a free account to keep your streak and get on the boards.'} Today’s races close in{' '}
              <span className="tabular-nums text-foreground">{countdown}</span>
            </SectionHeaderDescription>
          </SectionHeaderText>
          <SectionHeaderActions size="lg">
            <Button asChild>
              <Link to={play_target(Boolean(user))}>Play today’s races</Link>
            </Button>
            {user ? null : (
              <Button variant="ghost" asChild>
                <Link to="/login">Log in</Link>
              </Button>
            )}
          </SectionHeaderActions>
        </SectionHeader>
      </SectionContainer>
    </Section>
  );
}
