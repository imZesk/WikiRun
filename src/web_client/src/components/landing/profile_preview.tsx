import { Link } from 'react-router';
import { Fire } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { public_profile } from '../../api/social_types';
import { live_streak } from '../../shared/social_format';
import { CountryFlag, RegionFlag } from '../app/country_flag';
import { MedalIcon } from '../app/medal_row';
import { PlayerAvatar } from '../app/player_avatar';
import { RouteTrail } from '../app/route_trail';

function Figure({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="inline-flex items-center gap-1.5 text-lg font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

/** A real public profile, shown as a compact card: banner, avatar, place, level, streak and medals. */
export function ProfilePreview({ profile, loading, route, className }: { profile: public_profile | undefined; loading: boolean; route?: string[] | null; className?: string }) {
  if (loading) return <Skeleton className={cn('h-96 w-full rounded-2xl', className)} />;
  if (!profile) return null;
  const name = profile.display_name || profile.nickname;
  const streak = live_streak(profile.stats.current_daily_streak, profile.stats.last_daily_date);
  const medals = [...profile.medals].filter((medal) => medal.kind !== 'country' && medal.kind !== 'region').slice(0, 10);
  return (
    <article className={cn('overflow-hidden rounded-2xl bg-card ring-1 ring-border', className)} aria-label={`${name}’s profile`}>
      <div className="flex flex-col gap-5 p-5">
        <div className="flex items-center gap-3">
          <PlayerAvatar
            size="lg"
            nickname={profile.nickname}
            display_name={profile.display_name}
            avatar_url={profile.avatar_url}
            accent_color={profile.accent_color}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-heading text-lg font-semibold text-foreground">{name}</h3>
              {profile.region ? (
                <RegionFlag code={profile.region.code} label={profile.region.name} size={13} />
              ) : profile.country ? (
                <CountryFlag code={profile.country.code} label={profile.country.name} size={13} />
              ) : null}
            </div>
            <p className="truncate text-sm text-muted-foreground">
              @{profile.nickname}
              {profile.country ? ` · ${profile.region ? `${profile.region.name}, ` : ''}${profile.country.name}` : ''}
            </p>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0">
            <Link to={`/u/${encodeURIComponent(profile.nickname)}`}>View profile</Link>
          </Button>
        </div>
        {route && route.length >= 2 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Latest route</span>
            <RouteTrail titles={route} className="text-sm" />
          </div>
        ) : null}
        <dl className="grid grid-cols-3 divide-x divide-border rounded-lg ring-1 ring-border">
          <Figure label="Level" value={profile.level} />
          <Figure
            label="Streak"
            value={
              <>
                <Fire className="size-4 text-muted-foreground" aria-hidden="true" />
                {streak}
              </>
            }
          />
          <Figure label="Daily wins" value={profile.stats.daily_won} />
        </dl>
        {medals.length ? (
          <ul aria-label="Medals" className="flex flex-wrap gap-2">
            {medals.map((medal) => (
              <li key={medal.medal_id}>
                <Tooltip content={medal.label}>
                  <span tabIndex={0} className="grid size-10 place-items-center rounded-sm bg-background ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <MedalIcon medal={medal} size={16} className="size-8" />
                  </span>
                </Tooltip>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
