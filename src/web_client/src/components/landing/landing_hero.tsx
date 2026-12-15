import { Link } from 'react-router';
import { MedalScatter, landing_scatter } from './medal_scatter';
import { Button } from '@/components/ui/button';
import { Hero, HeroActions, HeroColumn, HeroContent, HeroMedia, HeroSubtitle, HeroTitle } from '@/components/ui/hero';
import { use_auth } from '../../hooks/use_auth';
import { use_today_challenge } from '../../hooks/use_social';
import { format_long_date } from '../../shared/format_utils';
import { play_target } from './landing_nav';
import { TodayRacePanel } from './today_race_panel';

// Adapted from Koala's hero-section-3: the split layout, with today's real race as the visual.
export function LandingHero() {
  const user = use_auth();
  const today = use_today_challenge();
  return (
    <Hero layout="split" className="relative bg-transparent">
      <MedalScatter medals={landing_scatter.hero} />
      <HeroContent className="gap-y-14 pt-12 pb-20 sm:pt-20 sm:pb-24 lg:min-h-[calc(100dvh-4.5rem)] lg:grid-cols-[1.1fr_1fr] lg:items-center lg:pt-12 lg:pb-16">
        <HeroColumn className="landing_rise gap-6">
          <p className="eyebrow tabular-nums">
            Five daily races{today.data ? ` · ${format_long_date(today.data.utc_date)}` : ''}
          </p>
          <HeroTitle className="max-w-xl font-semibold leading-[1.05] tracking-[-0.025em] lg:text-[4rem]">
            Race across Wikipedia, one link at a time
          </HeroTitle>
          <HeroSubtitle className="max-w-md text-pretty">
            Every day brings five themed races, from general knowledge to video games, pop culture, science and history. Get from one article to the other in five minutes, clicking only the links inside the real page.
          </HeroSubtitle>
          <HeroActions size="lg" className="mt-2">
            <Button asChild>
              <Link to={play_target(Boolean(user))}>Play today’s races</Link>
            </Button>
            <Button variant="ghost" asChild>
              <a href="#how_it_works">How it works</a>
            </Button>
          </HeroActions>
        </HeroColumn>
        <HeroMedia>
          <TodayRacePanel />
        </HeroMedia>
      </HeroContent>
    </Hero>
  );
}
