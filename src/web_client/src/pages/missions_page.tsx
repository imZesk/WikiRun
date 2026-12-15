import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadError } from '../components/app/load_error';
import { MissionsList } from '../components/app/missions_list';
import { use_document_title } from '../hooks/use_document_title';
import { use_missions } from '../hooks/use_social';

export function MissionsPage() {
  const missions = use_missions();
  use_document_title('Missions');
  const items = missions.data?.items ?? [];
  const daily = items.filter((item) => item.period !== 'weekly');
  const weekly = items.filter((item) => item.period === 'weekly');
  return (
    <LayoutContainer width="narrow" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Missions</PageHeaderHeading>
          <PageHeaderDescription>Three daily missions, the same for everyone, plus one for the week. They complete on their own as you race; claim them for XP</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      {missions.isError && !missions.data ? <LoadError title="Could not load your missions" error={missions.error} /> : null}
      <Card>
        <CardHeader>
          <CardTitle>Today</CardTitle>
          <CardDescription>{missions.data?.utc_date ? `${missions.data.utc_date} (UTC) · resets at midnight UTC` : 'Resets at midnight UTC'}</CardDescription>
        </CardHeader>
        <CardContent>{missions.isLoading ? <Skeleton className="h-40 w-full" /> : missions.isError && !missions.data ? <p className="text-sm text-muted-foreground">Not available right now</p> : <MissionsList items={daily} />}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>This week</CardTitle>
          <CardDescription>Resets on Monday (UTC)</CardDescription>
        </CardHeader>
        <CardContent>{missions.isLoading ? <Skeleton className="h-16 w-full" /> : missions.isError && !missions.data ? <p className="text-sm text-muted-foreground">Not available right now</p> : <MissionsList items={weekly} />}</CardContent>
      </Card>
    </LayoutContainer>
  );
}
