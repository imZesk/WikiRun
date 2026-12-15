import { Card, CardContent } from '@/components/ui/card';
import { LayoutContainer, PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderHeading } from '@/components/ui/layout';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadError } from '../components/app/load_error';
import { use_auth } from '../hooks/use_auth';
import { use_document_title } from '../hooks/use_document_title';
import { use_achievement_catalog, use_profile_achievements } from '../hooks/use_social';
import { AchievementTile } from './profile_page';

export function AchievementsPage() {
  const user = use_auth();
  use_document_title('Achievements');
  const catalog = use_achievement_catalog();
  const mine = use_profile_achievements(user?.nickname);
  const items = (user ? mine.data : catalog.data) ?? [];
  const loading = user ? mine.isLoading : catalog.isLoading;
  const failed = user ? mine.error : catalog.error;
  const unlocked = items.filter((item) => item.unlocked_at).length;
  const tiers: ('bronze' | 'silver' | 'gold')[] = ['bronze', 'silver', 'gold'];
  return (
    <LayoutContainer width="wide" gap={6}>
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderHeading>Achievements</PageHeaderHeading>
          <PageHeaderDescription>Each one adds a pixel medal to your profile and XP to your level</PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>
      {user && items.length ? (
        <Card>
          <CardContent className="flex flex-col gap-2 py-4">
            <div className="flex justify-between text-sm">
              <span className="text-foreground">{unlocked} of {items.length} unlocked</span>
              <span className="tabular-nums text-muted-foreground">{Math.round((unlocked / items.length) * 100)}%</span>
            </div>
            <Progress value={(unlocked / items.length) * 100} tone="brand" aria-label="Achievements unlocked" />
          </CardContent>
        </Card>
      ) : null}
      {loading ? (
        <Skeleton className="h-96 w-full" />
      ) : failed && !items.length ? (
        <LoadError title="Could not load achievements" error={failed} />
      ) : (
        tiers.map((tier) => {
          const group = items.filter((item) => item.tier === tier);
          if (!group.length) return null;
          return (
            <section key={tier} className="flex flex-col gap-3">
              <h2 className="eyebrow capitalize">{tier}</h2>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {group.map((item) => <AchievementTile key={item.achievement_id} item={item} />)}
              </ul>
            </section>
          );
        })
      )}
    </LayoutContainer>
  );
}
