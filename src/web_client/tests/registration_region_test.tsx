import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { set_transport } from '../src/api/api_client';
import { LocationFields } from '../src/components/app/location_fields';
import { preview_medals, validate_registration } from '../src/pages/auth_pages';
import { check_location, country_matches, region_required, spain_regions } from '../src/shared/geo_data';

const known = new Set(['ES', 'FR', 'GB', 'US']);

describe('registration: where are you from', () => {
  it('lists exactly the 17 communities and 2 autonomous cities', () => {
    expect(spain_regions).toHaveLength(19);
    expect(spain_regions.map((region) => region.code)).toContain('ES-CE');
    expect(spain_regions.map((region) => region.code)).toContain('ES-ML');
    expect(new Set(spain_regions.map((region) => region.code)).size).toBe(19);
  });

  it('requires a region only for Spain', () => {
    expect(region_required('ES')).toBe(true);
    expect(region_required('es')).toBe(true);
    expect(region_required('FR')).toBe(false);
    expect(region_required('')).toBe(false);
  });

  it('rejects Spain without a region and accepts Ceuta', () => {
    expect(check_location({ country_code: 'ES', region_code: '' }, known).errors.region_code).toBeTruthy();
    const ok = check_location({ country_code: 'es', region_code: 'es-ce' }, known);
    expect(ok.errors).toEqual({});
    expect(ok).toMatchObject({ country_code: 'ES', region_code: 'ES-CE' });
  });

  it('drops a stale region when the country is not Spain', () => {
    const result = check_location({ country_code: 'FR', region_code: 'ES-CT' }, known);
    expect(result.errors).toEqual({});
    expect(result.region_code).toBeNull();
  });

  it('rejects unknown countries and invalid regions', () => {
    expect(check_location({ country_code: 'XX', region_code: null }, known).errors.country_code).toBeTruthy();
    expect(check_location({ country_code: '', region_code: null }, known).errors.country_code).toBeTruthy();
    expect(check_location({ country_code: 'ES', region_code: 'ES-XX' }, known).errors.region_code).toBeTruthy();
  });

  it('builds the register payload with region null outside Spain', () => {
    const outside = validate_registration({ nickname: 'Ada_L', password: 'longenough', country_code: 'gb', region_code: 'ES-AN' }, known);
    expect(outside.payload).toEqual({ nickname: 'ada_l', password: 'longenough', country_code: 'GB', region_code: null });
    const spain = validate_registration({ nickname: 'ceuta_runner', password: 'longenough', country_code: 'ES', region_code: 'ES-CE' }, known);
    expect(spain.payload?.region_code).toBe('ES-CE');
    const bad = validate_registration({ nickname: 'x', password: 'short', country_code: 'ES', region_code: '' }, known);
    expect(bad.payload).toBeNull();
    expect(Object.keys(bad.errors).sort()).toEqual(['nickname', 'password', 'region_code']);
  });

  it('searches countries in English and Spanish, accent-blind', () => {
    const spain = { code: 'ES', name_en: 'Spain', name_es: 'España' };
    expect(country_matches('espana', spain)).toBe(true);
    expect(country_matches('Spa', spain)).toBe(true);
    expect(country_matches('es', spain)).toBe(true);
    expect(country_matches('fran', spain)).toBe(false);
  });

  it('previews the country and region flag medals', () => {
    const medals = preview_medals('ES', 'ES-CE', 'Spain');
    expect(medals.map((item) => item.kind)).toEqual(['country', 'region', 'level']);
    expect(medals[1]?.icon_url).toBe('/flags/regions/es/es-ce.svg');
    expect(preview_medals('FR', 'ES-CE').map((item) => item.kind)).toEqual(['country', 'level']);
  });

  it('shows the region select only when Spain is chosen', () => {
    set_transport(async () => ({ status: 200, body: { items: [] } }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const noop = (): void => undefined;
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <LocationFields country_code="FR" region_code="" on_country_change={noop} on_region_change={noop} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText(/Comunidad autónoma/)).toBeNull();
    rerender(
      <QueryClientProvider client={client}>
        <LocationFields country_code="ES" region_code="" on_country_change={noop} on_region_change={noop} />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Comunidad autónoma/)).toBeTruthy();
  });
});
