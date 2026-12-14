import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Fire, MagnifyingGlass } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem } from '@/components/ui/combobox';
import { EmptyState, EmptyStateDescription, EmptyStateTitle } from '@/components/ui/empty-state';
import { InputField, InputPrefix, InputRoot } from '@/components/ui/input';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { player_sort } from '../api/social_types';
import { CountryFlag, RegionFlag } from '../components/app/country_flag';
import { PlayerAvatar } from '../components/app/player_avatar';
import { PlayerName } from '../components/app/player_name';
import { use_document_title } from '../hooks/use_document_title';
import { use_countries, use_players } from '../hooks/use_social';
import { country_matches } from '../shared/geo_data';
import { format_number } from '../shared/social_format';

const page_size = 24;

export function PlayersPage() {
  const [search, set_search] = useSearchParams();
  const [query, set_query] = useState(search.get('query') ?? '');
  const country_code = search.get('country_code') ?? '';
  const sort = (search.get('sort') as player_sort | null) ?? 'xp';
  const page = Number(search.get('page') ?? 1) || 1;
  const countries = use_countries();
  use_document_title('Players');

  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = new URLSearchParams(search);
      if (query) next.set('query', query);
      else next.delete('query');
      next.delete('page');
      if (next.toString() !== search.toString()) set_search(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(id);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const players = use_players({ query: search.get('query') ?? undefined, country_code: country_code || undefined, sort, page, page_size });
  const items = players.data?.items ?? [];
  const total = players.data?.total;
  const set_param = (key: string, value: string): void => {
    const next = new URLSearchParams(search);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    set_search(next, { replace: true });
  };

  return (
    <LayoutContainer width="wide" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Players</PageHeaderHeading>
          <PageHeaderDescription>{total !== undefined ? `${format_number(total)} runners` : 'Find runners to follow'}</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <InputRoot className="md:max-w-xs">
          <InputPrefix><MagnifyingGlass /></InputPrefix>
          <InputField placeholder="Search by name or @handle" value={query} onChange={(event) => set_query(event.target.value)} aria-label="Search players" />
        </InputRoot>
        <Combobox
          value={country_code}
          onValueChange={(value) => set_param('country_code', value)}
          itemToString={(value) => countries.data?.find((item) => item.code === value)?.name_en ?? value}
          filter={(text, _label, keywords) => {
            const [code = '', name_en = '', name_es = ''] = keywords ?? [];
            return country_matches(text, { code, name_en, name_es }) ? 1 : 0;
          }}
        >
          <ComboboxInput
            placeholder="Any country"
            aria-label="Filter by country"
            className="md:max-w-60"
            prefix={country_code ? <CountryFlag code={country_code} label="" size={12} /> : undefined}
          />
          <ComboboxContent label="Countries">
            {(countries.data ?? []).map((option) => (
              <ComboboxItem key={option.code} value={option.code} textValue={option.name_en} keywords={[option.code, option.name_en, option.name_es]}>
                <span className="flex items-center gap-2"><CountryFlag code={option.code} label="" size={12} /> {option.name_en}</span>
              </ComboboxItem>
            ))}
            <ComboboxEmpty>No country matches.</ComboboxEmpty>
          </ComboboxContent>
        </Combobox>
        <ToggleGroup type="single" value={sort} onValueChange={(value: string) => value && set_param('sort', value)} aria-label="Sort players" className="md:ml-auto">
          <ToggleGroupItem value="xp">Top XP</ToggleGroupItem>
          <ToggleGroupItem value="streak">Streak</ToggleGroupItem>
          <ToggleGroupItem value="recent">Newest</ToggleGroupItem>
        </ToggleGroup>
      </div>
      {players.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-20" />)}</div>
      ) : items.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <li key={item.user_id} className="flex items-center gap-3 rounded-md bg-card p-3 ring-1 ring-border transition-colors hover:ring-brand/40">
              <PlayerAvatar size="lg" nickname={item.nickname} display_name={item.display_name} avatar_url={item.avatar_url} accent_color={item.accent_color} />
              <div className="min-w-0 flex-1">
                <PlayerName nickname={item.nickname} display_name={item.display_name} is_verified={item.is_verified} className="text-sm" />
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {item.country ? <CountryFlag code={item.country.code} label={item.country.name} size={10} /> : null}
                  {item.region ? <RegionFlag code={item.region.code} label={item.region.name} size={10} /> : null}
                  <span className="truncate">@{item.nickname}</span>
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-0.5 text-xs tabular-nums">
                <span className="font-semibold text-foreground">Lv {item.level ?? 1}</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground"><Fire className="size-3.5" /> {item.current_daily_streak ?? 0}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>
          <EmptyStateTitle>No runners match</EmptyStateTitle>
          <EmptyStateDescription>Try another name or clear the country filter.</EmptyStateDescription>
        </EmptyState>
      )}
      {total !== undefined && total > page_size ? (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => set_param('page', String(page - 1))}>Previous</Button>
          <span className="text-sm tabular-nums text-muted-foreground">Page {page} of {Math.ceil(total / page_size)}</span>
          <Button variant="outline" size="sm" disabled={page * page_size >= total} onClick={() => set_param('page', String(page + 1))}>Next</Button>
        </div>
      ) : null}
    </LayoutContainer>
  );
}
