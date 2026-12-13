import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { accent_hex, initials_of } from '../../shared/social_format';

interface player_avatar_props {
  nickname: string;
  display_name?: string | null;
  avatar_url?: string | null;
  accent_color?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'square' | 'circle';
  className?: string;
}

// square avatars get a radius proportional to their size, so small ones read as squares, not circles
const square_radius = {
  xs: 'rounded-[calc(var(--radius)*0.25)]',
  sm: 'rounded-[calc(var(--radius)*0.375)]',
  md: 'rounded-sm',
  lg: 'rounded-sm',
  xl: 'rounded-md',
} as const;

/** Avatar with initials on the player's accent colour: square on profiles, circle in stacks. */
export function PlayerAvatar({ nickname, display_name, avatar_url, accent_color, size = 'md', shape = 'square', className }: player_avatar_props) {
  const name = display_name || nickname;
  const is_default_accent = !accent_color || accent_color === 'blue';
  return (
    <Avatar size={size} shape={shape} className={cn(shape === 'square' && square_radius[size], className)}>
      {avatar_url ? <AvatarImage src={avatar_url} alt={name} className="[image-rendering:auto]" /> : null}
      {/* players who never picked an accent get a neutral tile instead of a wall of identical blue */}
      <AvatarFallback
        className={cn('font-semibold', is_default_accent ? 'bg-muted text-foreground' : 'text-white')}
        style={is_default_accent ? undefined : { backgroundColor: accent_hex(accent_color) }}
      >
        {initials_of(name)}
      </AvatarFallback>
    </Avatar>
  );
}
