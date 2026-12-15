import { Section, SectionContainer } from '@/components/ui/section';
import { MedalScatter, landing_scatter } from './medal_scatter';
import { SectionHeader, SectionHeaderDescription, SectionHeaderHeading, SectionHeaderText } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/tooltip';
import { use_achievement_catalog, use_countries } from '../../hooks/use_social';
import { achievement_icon_url, region_flag_url, spain_regions } from '../../shared/geo_data';
import { use_featured_route, use_featured_runner } from './landing_data';
import { ProfilePreview } from './profile_preview';
import { SectionLabel } from './section_label';

function MedalWall() {
  const catalog = use_achievement_catalog();
  if (catalog.isLoading) return <Skeleton className="h-56 w-full rounded-xl" />;
  const items = catalog.data ?? [];
  if (!items.length) return null;
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Achievement medals" className="flex flex-wrap gap-x-2 gap-y-3">
        {items.map((item) => (
          <li key={item.achievement_id}>
            <Tooltip content={`${item.name}: ${item.description}`}>
              <span
                tabIndex={0}
                className="grid size-14 place-items-center rounded-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={achievement_icon_url(item)}
                  alt={item.name}
                  width={48}
                  height={48}
                  draggable={false}
                  className="size-12 select-none [image-rendering:pixelated]"
                />
              </span>
            </Tooltip>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        <span className="tabular-nums text-foreground">{items.length}</span> achievements, each a pixel medal in bronze, silver or gold
      </p>
    </div>
  );
}

function FlagWall() {
  const countries = use_countries();
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Spanish region flags" className="flex flex-wrap gap-2">
        {spain_regions.map((region) => (
          <li key={region.code}>
            <Tooltip content={region.name}>
              <img
                tabIndex={0}
                src={region_flag_url(region.code)}
                alt={region.name}
                width={40}
                height={30}
                className="block h-[30px] w-10 rounded-[3px] object-cover ring-1 ring-inset ring-white/10 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </Tooltip>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Carry your country’s flag
        {countries.data?.length ? (
          <>
            {' '}(<span className="tabular-nums text-foreground">{countries.data.length}</span> to choose from)
          </>
        ) : null}
        , and in Spain your region’s too: all <span className="tabular-nums text-foreground">{spain_regions.length}</span>, from Andalucía to Ceuta and Melilla
      </p>
    </div>
  );
}

export function MedalsShowcase() {
  const { nickname, profile } = use_featured_runner();
  const { attempt } = use_featured_route(nickname);
  return (
    <Section id="medals" className="relative scroll-mt-4">
      <MedalScatter medals={landing_scatter.medals} />
      <SectionContainer width="default">
        <SectionHeader align="left">
          <SectionHeaderText>
            <SectionLabel>Medals and profiles</SectionLabel>
            <SectionHeaderHeading className="max-w-2xl">A profile that shows where you have been</SectionHeaderHeading>
            <SectionHeaderDescription className="max-w-xl">
              Pick an avatar and a banner, earn XP and levels, and wear the medals you unlock next to your flag.
            </SectionHeaderDescription>
          </SectionHeaderText>
        </SectionHeader>
        <div className="grid items-start gap-12 lg:grid-cols-[1fr_22rem] lg:gap-16">
          <div className="flex flex-col gap-12">
            <MedalWall />
            <FlagWall />
          </div>
          <ProfilePreview profile={profile.data} loading={profile.isLoading} route={attempt?.route_titles ?? null} />
        </div>
      </SectionContainer>
    </Section>
  );
}
