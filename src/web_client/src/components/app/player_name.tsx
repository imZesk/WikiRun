import { Link } from 'react-router';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { medal_icon_url } from '../../shared/geo_data';

export function VerifiedMark({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <Tooltip content="Verified runner">
      <img
        src={medal_icon_url('verified')}
        alt="Verified"
        width={size}
        height={size}
        tabIndex={0}
        className={cn('inline-block shrink-0 align-[-0.15em] [image-rendering:pixelated]', className)}
      />
    </Tooltip>
  );
}

interface player_name_props {
  nickname: string;
  display_name?: string | null;
  is_verified?: boolean;
  link?: boolean;
  show_handle?: boolean;
  className?: string;
}

/** "Display Name ✓ @handle", linking to the profile. */
export function PlayerName({ nickname, display_name, is_verified, link = true, show_handle = false, className }: player_name_props) {
  const name = display_name || nickname;
  const label = (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className="truncate font-medium text-foreground">{name}</span>
      {is_verified ? <VerifiedMark size={14} /> : null}
      {show_handle && display_name ? <span className="truncate text-muted-foreground">@{nickname}</span> : null}
    </span>
  );
  if (!link) return <span className={cn('min-w-0', className)}>{label}</span>;
  return (
    <Link to={`/u/${encodeURIComponent(nickname)}`} className={cn('min-w-0 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}>
      {label}
    </Link>
  );
}
