import { Fire, Medal, Trophy, TrendUp, UserPlus } from 'koala-icons';
import { Link } from 'react-router';
import {
  ActivityActor,
  ActivityBody,
  ActivityContent,
  ActivityFeed,
  ActivityHeader,
  ActivityIcon,
  ActivityItem,
  ActivityMarker,
  ActivityTime,
} from '@/components/ui/activity-feed';
import type { activity_item } from '../../api/social_types';
import { relative_time } from '../../shared/social_format';

function describe(item: activity_item): { verb: React.ReactNode; body?: string; icon: React.ReactNode; tone: 'brand' | 'success' | 'warning' | 'purple' | 'info' } {
  const payload = item.payload ?? {};
  switch (item.kind) {
    case 'won_daily':
      return { verb: 'won the daily', body: payload['score'] !== undefined ? `${String(payload['score'])} points` : undefined, icon: <Trophy />, tone: 'success' };
    case 'new_streak_record':
      return { verb: 'set a new streak record', body: (payload['longest_daily_streak'] ?? payload['streak']) !== undefined ? `${String(payload['longest_daily_streak'] ?? payload['streak'])} days in a row` : undefined, icon: <Fire />, tone: 'warning' };
    case 'achievement_unlocked':
      return { verb: 'unlocked an achievement', body: String(payload['name'] ?? payload['achievement_id'] ?? ''), icon: <Medal />, tone: 'purple' };
    case 'level_up':
      return { verb: `reached level ${String(payload['level'] ?? '')}`, icon: <TrendUp />, tone: 'brand' };
    case 'followed': {
      const nickname = String(payload['followee_nickname'] ?? payload['nickname'] ?? '');
      return {
        verb: (
          <>
            followed{' '}
            <Link to={`/u/${encodeURIComponent(nickname)}`} className="font-medium text-foreground hover:underline">
              {String(payload['followee_display_name'] ?? payload['display_name'] ?? '') || `@${nickname}`}
            </Link>
          </>
        ),
        icon: <UserPlus />,
        tone: 'info',
      };
    }
    default:
      return { verb: item.kind.replace(/_/g, ' '), icon: <Medal />, tone: 'brand' };
  }
}

/** `me` (the viewer's nickname) turns their own entries into "You", so a feed of mostly-you does not repeat your name. */
export function ActivityList({ items, limit, me }: { items: activity_item[]; limit?: number; me?: string | null }) {
  const shown = limit ? items.slice(0, limit) : items;
  return (
    <ActivityFeed>
      {shown.map((item) => {
        const text = describe(item);
        return (
          <ActivityItem key={item.activity_id}>
            <ActivityMarker>
              <ActivityIcon>{text.icon}</ActivityIcon>
            </ActivityMarker>
            <ActivityContent>
              <ActivityHeader>
                <ActivityActor asChild>
                  <Link to={`/u/${encodeURIComponent(item.actor.nickname)}`} className="hover:underline">
                    {me && item.actor.nickname === me ? 'You' : item.actor.display_name || item.actor.nickname}
                  </Link>
                </ActivityActor>
                {text.verb}
                <ActivityTime dateTime={item.created_at}>{relative_time(item.created_at)}</ActivityTime>
              </ActivityHeader>
              {text.body ? <ActivityBody>{text.body}</ActivityBody> : null}
            </ActivityContent>
          </ActivityItem>
        );
      })}
    </ActivityFeed>
  );
}
