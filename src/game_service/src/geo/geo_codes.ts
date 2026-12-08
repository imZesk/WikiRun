// "Where are you from?" codes accepted at registration.
// Countries: every officially assigned ISO 3166-1 alpha-2 code (249) plus XK (Kosovo,
// user-assigned but in common use and shipped by flag-icons).
// Spanish regions: the 17 autonomous communities + 2 autonomous cities, ISO 3166-2:ES form.

const COUNTRY_CODE_LIST = `
AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ
EC EE EG EH ER ES ET
FI FJ FK FM FO FR
GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU
ID IE IL IM IN IO IQ IR IS IT
JE JM JO JP
KE KG KH KI KM KN KP KR KW KY KZ
LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
NA NC NE NF NG NI NL NO NP NR NU NZ
OM
PA PE PF PG PH PK PL PM PN PR PS PT PW PY
QA
RE RO RS RU RW
SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ
UA UG UM US UY UZ
VA VC VE VG VI VN VU
WF WS
XK
YE YT
ZA ZM ZW
`;

export const COUNTRY_CODES: readonly string[] = COUNTRY_CODE_LIST.trim().split(/\s+/);
export const COUNTRY_CODE_SET: ReadonlySet<string> = new Set(COUNTRY_CODES);

export const SPAIN_COUNTRY_CODE = 'ES';

export const ES_REGIONS: ReadonlyArray<{ code: string; name: string }> = [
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
export const ES_REGION_CODE_SET: ReadonlySet<string> = new Set(ES_REGIONS.map((r) => r.code));

export function is_valid_country_code(value: unknown): value is string {
  return typeof value === 'string' && COUNTRY_CODE_SET.has(value);
}

/** region_code is required iff country_code is ES, and must then be one of the 19 ES regions; null otherwise. */
export function is_valid_region_for_country(country_code: unknown, region_code: unknown): boolean {
  if (country_code === SPAIN_COUNTRY_CODE) return typeof region_code === 'string' && ES_REGION_CODE_SET.has(region_code);
  return region_code === null || region_code === undefined;
}
