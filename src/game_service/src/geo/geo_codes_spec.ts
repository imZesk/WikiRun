import { COUNTRY_CODES, ES_REGIONS, is_valid_country_code, is_valid_region_for_country } from './geo_codes.js';

describe('geo_codes', () => {
  it('lists the 249 ISO 3166-1 alpha-2 codes plus XK, without duplicates', () => {
    expect(COUNTRY_CODES).toHaveLength(250);
    expect(new Set(COUNTRY_CODES).size).toBe(250);
    for (const code of ['ES', 'FR', 'US', 'GB', 'JP', 'AX', 'SS', 'XK']) expect(is_valid_country_code(code)).toBe(true);
    for (const code of ['UK', 'EU', 'XX', 'es', '', null]) expect(is_valid_country_code(code)).toBe(false);
  });

  it('has the 17 autonomous communities + Ceuta and Melilla', () => {
    expect(ES_REGIONS).toHaveLength(19);
    expect(ES_REGIONS.map((r) => r.code)).toEqual(expect.arrayContaining(['ES-CE', 'ES-ML', 'ES-MD', 'ES-CT', 'ES-PV', 'ES-CN']));
    for (const r of ES_REGIONS) expect(r.code).toMatch(/^ES-[A-Z]{2}$/);
  });

  it('requires a region only for Spain', () => {
    expect(is_valid_region_for_country('ES', 'ES-CE')).toBe(true);
    expect(is_valid_region_for_country('ES', undefined)).toBe(false);
    expect(is_valid_region_for_country('ES', 'ES-XX')).toBe(false);
    expect(is_valid_region_for_country('FR', null)).toBe(true);
    expect(is_valid_region_for_country('FR', undefined)).toBe(true);
    expect(is_valid_region_for_country('FR', 'ES-AN')).toBe(false);
  });
});
