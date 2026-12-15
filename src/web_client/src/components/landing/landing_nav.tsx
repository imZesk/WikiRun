import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { BrandMark } from '../app/brand_mark';
import { use_auth } from '../../hooks/use_auth';

const anchors = [
  { href: '#how_it_works', label: 'How it works' },
  { href: '#medals', label: 'Medals' },
  { href: '#leaderboards', label: 'Leaderboards' },
  { href: '#ranked', label: 'Ranked' },
];

/** Where the one primary action goes: sign up first when logged out, straight into the race otherwise. */
export function play_target(logged_in: boolean): string {
  return logged_in ? '/play/daily' : '/register';
}

export function LandingNav() {
  const user = use_auth();
  return (
    <header className="mx-auto flex h-18 w-full max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-8">
      <Link to="/welcome" aria-label="WikiRun" className="-mx-1 flex items-center rounded-sm px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <BrandMark />
      </Link>
      <nav aria-label="Sections" className="ms-4 hidden items-center gap-1 md:flex">
        {anchors.map((anchor) => (
          <a
            key={anchor.href}
            href={anchor.href}
            className="rounded-sm px-3 py-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {anchor.label}
          </a>
        ))}
      </nav>
      <div className="ms-auto flex items-center gap-1 sm:gap-4">
        {user ? (
          <Link to="/" className="rounded-sm px-2 py-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            Dashboard
          </Link>
        ) : (
          <Link to="/login" className="rounded-sm px-2 py-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            Log in
          </Link>
        )}
        <Button size="md" asChild>
          <Link to={play_target(Boolean(user))}>Play today’s races</Link>
        </Button>
      </div>
    </header>
  );
}
