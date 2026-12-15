import { Link } from 'react-router';
import { MedalScatter, landing_scatter } from './medal_scatter';
import { Section, SectionContainer } from '@/components/ui/section';
import { SectionHeader, SectionHeaderDescription, SectionHeaderHeading, SectionHeaderText } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { format_long_date } from '../../shared/format_utils';
import { format_duration_ms } from '../../shared/social_format';
import { RouteTrail } from '../app/route_trail';
import { use_featured_route, use_featured_runner } from './landing_data';
import { SectionLabel } from './section_label';

const steps = [
  {
    number: '1',
    title: 'Same race for everyone',
    text: 'Five themed races a day, each with one start and one target for the whole world. Practice races are unlimited.',
  },
  {
    number: '2',
    title: 'Only the links inside',
    text: 'The full, current English article is the only map. Every move is a click on one of its links.',
  },
  {
    number: '3',
    title: 'Fewer clicks beat speed',
    text: 'Score is 1000, minus 50 per click, minus one per second. Share your route without giving it away.',
  },
];

function FeaturedRoute() {
  const { nickname, profile } = use_featured_runner();
  const { attempt, loading } = use_featured_route(nickname);
  if (loading || profile.isLoading) return <Skeleton className="h-16 w-full max-w-xl" />;
  if (!attempt || !attempt.route_titles) return null;
  const name = profile.data?.display_name || nickname;
  const clicks = attempt.route_titles.length - 1;
  return (
    <figure className="flex flex-col gap-3">
      <div className="text-sm font-medium text-foreground">{name}’s route, one click at a time</div>
      <RouteTrail titles={attempt.route_titles} className="text-lg sm:text-xl" />
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>
          {name}, {attempt.utc_date ? format_long_date(attempt.utc_date) : 'daily race'}
        </span>
        <span className="tabular-nums">
          {clicks} {clicks === 1 ? 'click' : 'clicks'} · {format_duration_ms(attempt.elapsed_ms)}
          {attempt.score !== null ? ` · ${attempt.score} pts` : ''}
        </span>
        <Link
          to={`/replay/${encodeURIComponent(attempt.attempt_id)}`}
          className="text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
        >
          Watch the replay
        </Link>
      </figcaption>
    </figure>
  );
}

// Adapted from Koala's feature-section-6: bare columns hung off a hairline, under a left-aligned header.
export function HowItWorks() {
  return (
    <Section id="how_it_works" className="relative scroll-mt-4">
      <MedalScatter medals={landing_scatter.how} />
      <SectionContainer width="default">
        <SectionHeader align="left">
          <SectionHeaderText>
            <SectionLabel>How it works</SectionLabel>
            <SectionHeaderHeading className="max-w-2xl">Three rules and the whole of Wikipedia</SectionHeaderHeading>
            <SectionHeaderDescription className="max-w-xl">
              The race opens inside a classic MonoBook window, the way the encyclopedia looked in 2005. Every link in it is a real one.
            </SectionHeaderDescription>
          </SectionHeaderText>
        </SectionHeader>

        <ol className="grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-3">
          {steps.map((step) => (
            <li key={step.number} className="relative ps-6">
              <span aria-hidden="true" className="absolute inset-y-0 start-0 w-px bg-border" />
              <span aria-hidden="true" className="absolute start-0 top-0 h-8 w-0.5 bg-foreground" />
              <div className="text-sm tabular-nums text-muted-foreground">{step.number}</div>
              <h3 className="mt-2 text-base font-semibold text-balance text-foreground">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-pretty text-body">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="flex flex-col gap-12">
          <figure className="flex flex-col gap-3">
            <div className="overflow-hidden rounded-xl ring-1 ring-border">
              <img
                src="/images/landing/classic_view_france.webp"
                alt="The classic race window: the Wikipedia article on France in a 2005 MonoBook layout, inside an old browser window, replaying a route from France to Pinniped"
                width={1704}
                height={920}
                loading="lazy"
                className="block h-auto w-full"
              />
            </div>
            <figcaption className="text-sm text-muted-foreground">Inside the race window, a replay from France to Pinniped</figcaption>
          </figure>
          <FeaturedRoute />
        </div>
      </SectionContainer>
    </Section>
  );
}
