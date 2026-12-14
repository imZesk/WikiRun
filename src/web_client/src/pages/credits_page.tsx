import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { RegionFlag } from '../components/app/country_flag';
import { use_document_title } from '../hooks/use_document_title';

interface region_credit {
  code: string;
  name: string;
  file: string;
  source_url: string;
  license: string;
  author: string;
}

/** Shipped with the flags: public/flags/regions/es/regions.json (same data as ATTRIBUTION.md). */
async function load_region_credits(): Promise<region_credit[]> {
  const response = await fetch('/flags/regions/es/regions.json');
  if (!response.ok) throw new Error(`regions.json ${response.status}`);
  return (await response.json()) as region_credit[];
}

/** Licences and attribution for third-party content shown on the site. */
export function CreditsPage() {
  use_document_title('Credits');
  const regions = useQuery({ queryKey: ['credits', 'regions'], queryFn: load_region_credits, staleTime: Infinity });
  return (
    <LayoutContainer width="default" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Credits</PageHeaderHeading>
          <PageHeaderDescription>Where the articles, flags and medals on WikiRun come from.</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Articles</CardTitle>
          <CardDescription>
            Article text and images come from English Wikipedia and Wikimedia Commons, by their contributors, under CC BY-SA 4.0
            (images keep their own Commons licences). Every race page links the article history and the pinned revision.
            WikiRun is an independent student project, not affiliated with or endorsed by the Wikimedia Foundation. Wikipedia and the puzzle globe logo are trademarks of the Wikimedia Foundation, shown only to refer to Wikipedia.
          </CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Country flags</CardTitle>
          <CardDescription>
            From the open-source <a className="text-link hover:underline" href="https://github.com/lipis/flag-icons" target="_blank" rel="noreferrer">flag-icons</a> project
            by Panayiotis Lipiridis and contributors, MIT licence (<a className="text-link hover:underline" href="/flags/countries/LICENSE" target="_blank" rel="noreferrer">licence text</a>).
          </CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Spanish autonomous community and city flags</CardTitle>
          <CardDescription>Files from Wikimedia Commons. Licence and author as stated on each file page.</CardDescription>
        </CardHeader>
        <CardContent>
          {regions.isLoading ? <Skeleton className="h-64 w-full" /> : null}
          {regions.isError ? <p className="text-sm text-muted-foreground">The credit list could not be loaded.</p> : null}
          <ul className="flex flex-col divide-y divide-border">
            {(regions.data ?? []).map((region) => (
              <li key={region.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <RegionFlag code={region.code} label="" size={14} />
                <span className="min-w-36 font-medium">{region.name}</span>
                <span className="text-muted-foreground">{region.license}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{region.author}</span>
                <a className="text-link hover:underline" href={region.source_url} target="_blank" rel="noreferrer">Commons page</a>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Medals, logo and skin</CardTitle>
          <CardDescription>The pixel medals, the WikiRun logo and the MonoBook-style game skin are original work made for this project.</CardDescription>
        </CardHeader>
      </Card>
    </LayoutContainer>
  );
}
