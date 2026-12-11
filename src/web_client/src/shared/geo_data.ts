// Static geography the client needs before the API answers: flag paths and the
// 17 autonomous communities + 2 autonomous cities of Spain (ISO 3166-2:ES).

export interface spain_region {
  code: string;
  name: string;
}

export const spain_regions: readonly spain_region[] = [
  { code: 'ES-AN', name: 'Andalucía' },
  { code: 'ES-AR', name: 'Aragón' },
  { code: 'ES-AS', name: 'Asturias' },
  { code: 'ES-IB', name: 'Illes Balears' },
  { code: 'ES-CN', name: 'Canarias' },
  { code: 'ES-CB', name: 'Cantabria' },
  { code: 'ES-CL', name: 'Castilla y León' },
  { code: 'ES-CM', name: 'Castilla-La Mancha' },
  { code: 'ES-CT', name: 'Catalunya' },
  { code: 'ES-EX', name: 'Extremadura' },
  { code: 'ES-GA', name: 'Galicia' },
  { code: 'ES-MD', name: 'Comunidad de Madrid' },
  { code: 'ES-MC', name: 'Región de Murcia' },
  { code: 'ES-NC', name: 'Navarra' },
  { code: 'ES-PV', name: 'País Vasco' },
  { code: 'ES-RI', name: 'La Rioja' },
  { code: 'ES-VC', name: 'Comunitat Valenciana' },
  { code: 'ES-CE', name: 'Ceuta' },
  { code: 'ES-ML', name: 'Melilla' },
];

const region_codes = new Set(spain_regions.map((region) => region.code));

export function country_flag_url(code: string, ratio: '4x3' | '1x1' = '4x3'): string {
  return `/flags/countries/${ratio}/${code.toLowerCase()}.svg`;
}

export function region_flag_url(code: string): string {
  return `/flags/regions/es/${code.toLowerCase()}.svg`;
}

export function medal_icon_url(medal_id: string): string {
  return `/medals/${medal_id}.svg`;
}

/** The pixel medal of an achievement: the server's icon_url, else the asset named after its id. */
export function achievement_icon_url(item: { achievement_id: string; icon_url?: string | null }): string {
  return item.icon_url || medal_icon_url(`achievement_${item.achievement_id}`);
}

export function region_name(code: string | null | undefined): string | null {
  if (!code) return null;
  return spain_regions.find((region) => region.code === code.toUpperCase())?.name ?? null;
}

/** A region is asked for (and required) only when the country is Spain. */
export function region_required(country_code: string | null | undefined): boolean {
  return (country_code ?? '').toUpperCase() === 'ES';
}

export function is_valid_region(code: string | null | undefined): boolean {
  return Boolean(code && region_codes.has(code.toUpperCase()));
}

export interface location_input {
  country_code: string | null | undefined;
  region_code: string | null | undefined;
}

export interface location_check {
  country_code: string | null;
  region_code: string | null;
  errors: { country_code?: string; region_code?: string };
}

/**
 * Mirrors the server rule: country is required (ISO alpha-2 from the list when given),
 * region is required iff the country is ES and must be null otherwise.
 */
export function check_location(input: location_input, known_countries?: ReadonlySet<string>): location_check {
  const errors: location_check['errors'] = {};
  const country_code = (input.country_code ?? '').trim().toUpperCase() || null;
  let region_code = (input.region_code ?? '').trim().toUpperCase() || null;
  if (!country_code) {
    errors.country_code = 'Tell us where you are from.';
  } else if (!/^[A-Z]{2}$/.test(country_code) || (known_countries && known_countries.size > 0 && !known_countries.has(country_code))) {
    errors.country_code = 'Pick a country from the list.';
  }
  if (region_required(country_code)) {
    if (!region_code) errors.region_code = 'Pick your autonomous community or city.';
    else if (!is_valid_region(region_code)) errors.region_code = 'Pick a region from the list.';
  } else {
    region_code = null;
  }
  return { country_code, region_code, errors };
}

/** Accent-blind, case-blind search over English and Spanish country names and the code. */
export function fold_text(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function country_matches(query: string, option: { code: string; name_en: string; name_es: string }): boolean {
  const needle = fold_text(query.trim());
  if (!needle) return true;
  return [option.code, option.name_en, option.name_es].some((value) => fold_text(value).includes(needle));
}
