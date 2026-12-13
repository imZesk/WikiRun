import { cn } from '@/lib/utils';
import { country_flag_url, region_flag_url } from '../../shared/geo_data';

interface flag_props {
  code: string;
  label?: string;
  /** Height in px; flags are 4:3. */
  size?: number;
  className?: string;
}

/** A country flag from /flags/countries (flag-icons, MIT). */
export function CountryFlag({ code, label, size = 15, className }: flag_props) {
  return (
    <img
      src={country_flag_url(code)}
      alt={label ?? code}
      title={label}
      width={Math.round((size * 4) / 3)}
      height={size}
      loading="lazy"
      className={cn('inline-block shrink-0 rounded-[2px] object-cover align-middle ring-1 ring-inset ring-black/20', className)}
    />
  );
}

/** A Spanish autonomous community / city flag from /flags/regions/es (Wikimedia Commons). */
export function RegionFlag({ code, label, size = 15, className }: flag_props) {
  return (
    <img
      src={region_flag_url(code)}
      alt={label ?? code}
      title={label}
      width={Math.round((size * 4) / 3)}
      height={size}
      loading="lazy"
      className={cn('inline-block shrink-0 rounded-[2px] object-cover align-middle ring-1 ring-inset ring-black/20', className)}
    />
  );
}
