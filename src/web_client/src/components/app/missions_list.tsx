import { CheckCircle, Gift } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { error_message } from '../../api/api_client';
import type { mission } from '../../api/social_types';
import { use_claim_mission } from '../../hooks/use_social';

export function MissionRow({ item, compact = false }: { item: mission; compact?: boolean }) {
  const claim = use_claim_mission();
  const done = Boolean(item.completed_at);
  const claimed = Boolean(item.claimed_at);
  const percent = item.target > 0 ? Math.round((Math.min(item.progress, item.target) / item.target) * 100) : 0;
  const on_claim = (): void => {
    claim.mutate(item.mission_id, {
      onSuccess: (result) => toast.success(`+${result.xp_awarded ?? item.xp} XP`, { description: `Mission claimed: ${item.title}` }),
      onError: (cause) => toast.error(error_message(cause)),
    });
  };
  return (
    <li className={cn('flex items-center gap-3', compact ? 'py-2' : 'py-3')} data-mission_state={claimed ? 'claimed' : done ? 'done' : 'open'}>
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-sm', 'bg-muted text-muted-foreground')}>
        {claimed ? <CheckCircle /> : <Gift />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={cn('truncate text-sm font-medium', claimed ? 'text-muted-foreground' : 'text-foreground')}>{item.title}</span>
          {item.period === 'weekly' ? <span className="text-xs text-muted-foreground">Weekly</span> : null}
        </div>
        {!compact && item.description ? <p className="truncate text-xs text-muted-foreground">{item.description}</p> : null}
        <div className="mt-1.5 flex items-center gap-2">
          <Progress value={percent} size="xs" tone="foreground" className="flex-1" aria-label={`${item.title} progress`} />
          <span className="text-xs tabular-nums text-muted-foreground">{Math.min(item.progress, item.target)}/{item.target}</span>
        </div>
      </div>
      {done && !claimed ? (
        <Button size="sm" onClick={on_claim} loading={claim.isPending}>Claim +{item.xp}</Button>
      ) : (
        <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{claimed ? 'Claimed' : `+${item.xp} XP`}</span>
      )}
    </li>
  );
}

export function MissionsList({ items, compact = false }: { items: mission[]; compact?: boolean }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {items.map((item) => (
        <MissionRow key={`${item.mission_id}@${item.period_key}`} item={item} compact={compact} />
      ))}
    </ul>
  );
}
