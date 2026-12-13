import { useMemo } from 'react';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem } from '@/components/ui/combobox';
import { Field, FieldError, FieldHint, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { country_option, region_option } from '../../api/social_types';
import { country_matches, region_flag_url, region_required, spain_regions } from '../../shared/geo_data';
import { use_countries, use_regions } from '../../hooks/use_social';
import { CountryFlag, RegionFlag } from './country_flag';

interface location_fields_props {
  country_code: string;
  region_code: string;
  on_country_change: (code: string) => void;
  on_region_change: (code: string) => void;
  errors?: { country_code?: string; region_code?: string };
  disabled?: boolean;
}

/** "Where are you from?": a country combobox (English + Spanish names) and, for Spain, the 19 regions. */
export function LocationFields({ country_code, region_code, on_country_change, on_region_change, errors = {}, disabled }: location_fields_props) {
  const countries = use_countries();
  const regions = use_regions();
  const options: country_option[] = countries.data ?? [];
  const by_code = useMemo(() => new Map(options.map((option) => [option.code, option])), [options]);
  const region_options: region_option[] = regions.data?.length
    ? regions.data
    : spain_regions.map((region) => ({ code: region.code, name: region.name, flag_url: region_flag_url(region.code) }));
  const selected = by_code.get(country_code);

  return (
    <>
      <Field hasError={Boolean(errors.country_code)} disabled={disabled}>
        <FieldLabel required>Where are you from?</FieldLabel>
        <Combobox
          value={country_code}
          onValueChange={(value) => on_country_change(value)}
          itemToString={(value) => by_code.get(value)?.name_en ?? value}
          filter={(query, _text, keywords) => {
            const [code = '', name_en = '', name_es = ''] = keywords ?? [];
            return country_matches(query, { code, name_en, name_es }) ? 1 : 0;
          }}
        >
          <ComboboxInput
            placeholder={countries.isLoading ? 'Loading countries…' : 'Search a country (English or Spanish)'}
            prefix={selected ? <CountryFlag code={selected.code} label={selected.name_en} size={12} /> : undefined}
            aria-label="Country"
          />
          <ComboboxContent label="Countries">
            {options.map((option) => (
              <ComboboxItem key={option.code} value={option.code} textValue={option.name_en} keywords={[option.code, option.name_en, option.name_es]}>
                <span className="flex min-w-0 items-center gap-2">
                  <CountryFlag code={option.code} label="" size={12} />
                  <span className="truncate">{option.name_en}</span>
                  {option.name_es && option.name_es !== option.name_en ? <span className="truncate text-xs text-muted-foreground">{option.name_es}</span> : null}
                </span>
              </ComboboxItem>
            ))}
            <ComboboxEmpty>No country matches.</ComboboxEmpty>
          </ComboboxContent>
        </Combobox>
        {errors.country_code ? <FieldError>{errors.country_code}</FieldError> : <FieldHint>Shown as a flag medal on your profile.</FieldHint>}
      </Field>
      {region_required(country_code) ? (
        <Field hasError={Boolean(errors.region_code)} disabled={disabled}>
          <FieldLabel required>Comunidad autónoma / ciudad autónoma</FieldLabel>
          <Select value={region_code || undefined} onValueChange={on_region_change}>
            <SelectTrigger aria-label="Comunidad autónoma o ciudad autónoma">
              <SelectValue placeholder="Elige tu comunidad o ciudad" />
            </SelectTrigger>
            <SelectContent>
              {region_options.map((region) => (
                <SelectItem key={region.code} value={region.code} textValue={region.name}>
                  <span className="flex items-center gap-2">
                    <RegionFlag code={region.code} label="" size={12} />
                    {region.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.region_code ? <FieldError>{errors.region_code}</FieldError> : <FieldHint>Spanish runners also get their region’s flag. <a href="/credits" target="_blank" rel="noreferrer" className="underline">Flag credits</a></FieldHint>}
        </Field>
      ) : null}
    </>
  );
}
