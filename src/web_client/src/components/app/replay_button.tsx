import { Link } from 'react-router';
import { PlayCircle } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function replay_path(attempt_id: string): string {
  return `/replay/${encodeURIComponent(attempt_id)}`;
}

/** Icon button that opens the replay of one attempt (the server applies the spoiler rule). */
export function ReplayButton({ attempt_id, label = 'Watch replay', className }: { attempt_id: string; label?: string; className?: string }) {
  return (
    <Tooltip content={label}>
      <Button variant="ghost" size="sm" iconOnly asChild className={cn('shrink-0 text-muted-foreground hover:text-foreground', className)}>
        <Link to={replay_path(attempt_id)} aria-label={label} data-testid="replay_button">
          <PlayCircle />
        </Link>
      </Button>
    </Tooltip>
  );
}
