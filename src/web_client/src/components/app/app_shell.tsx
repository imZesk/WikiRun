import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  GearSix,
  House,
  ListChecks,
  Medal,
  Play,
  ShieldStar,
  Shuffle,
  SignIn,
  SignOut,
  Trophy,
  User,
  UsersThree,
  Info,
} from 'koala-icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Layout,
  LayoutContent,
  LayoutHeader,
  LayoutMobileBar,
  LayoutMobileSidebar,
  LayoutSidebar,
  LayoutSidebarTrigger,
} from '@/components/ui/layout';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarItem,
  SidebarItemCount,
  SidebarSwitcher,
} from '@/components/ui/sidebar';
import { toast } from '@/components/ui/toast';
import { clear_session } from '../../api/auth_store';
import { use_auth } from '../../hooks/use_auth';
import { use_missions, use_my_profile } from '../../hooks/use_social';
import { BrandMark } from './brand_mark';
import { PlayerAvatar } from './player_avatar';
import { StreakDisplay } from './streak_display';
import { ThemeToggle } from './theme_toggle';

interface nav_entry {
  to: string;
  label: string;
  icon: ReactNode;
  match?: (path: string) => boolean;
  count?: number;
}

function NavGroup({ label, entries }: { label?: string; entries: nav_entry[] }) {
  const { pathname } = useLocation();
  return (
    <SidebarGroup aria-label={label ?? 'Primary'}>
      {label ? <SidebarGroupLabel>{label}</SidebarGroupLabel> : null}
      {entries.map((entry) => {
        const active = entry.match ? entry.match(pathname) : pathname === entry.to;
        return (
          <SidebarItem key={entry.to} asChild active={active} label={entry.label}>
            <Link to={entry.to}>
              {entry.icon}
              {entry.label}
              {entry.count ? <SidebarItemCount variant="pill" tone="brand" srLabel="to claim" className="rounded-xs">{entry.count}</SidebarItemCount> : null}
            </Link>
          </SidebarItem>
        );
      })}
    </SidebarGroup>
  );
}

function SiteSidebar() {
  const user = use_auth();
  const navigate = useNavigate();
  const profile = use_my_profile();
  const missions = use_missions();
  const claimable = (missions.data?.items ?? []).filter((item) => item.completed_at && !item.claimed_at).length;

  const play: nav_entry[] = [
    { to: '/', label: 'Home', icon: <House /> },
    { to: '/play/daily', label: 'Daily race', icon: <Play />, match: (path) => path === '/play/daily' },
    { to: '/play/practice', label: 'Practice', icon: <Shuffle />, match: (path) => path === '/play/practice' },
    { to: '/arena', label: 'Ranked', icon: <ShieldStar />, match: (path) => path.startsWith('/arena') },
  ];
  const community: nav_entry[] = [
    { to: '/leaderboards', label: 'Leaderboards', icon: <Trophy /> },
    { to: '/players', label: 'Players', icon: <UsersThree /> },
    { to: '/missions', label: 'Missions', icon: <ListChecks />, count: claimable },
    { to: '/achievements', label: 'Achievements', icon: <Medal /> },
  ];
  const account: nav_entry[] = user
    ? [
        { to: `/u/${encodeURIComponent(user.nickname)}`, label: 'My profile', icon: <User />, match: (path) => path.toLowerCase() === `/u/${user.nickname.toLowerCase()}` },
        { to: '/me/settings', label: 'Settings', icon: <GearSix /> },
      ]
    : [{ to: '/login', label: 'Log in', icon: <SignIn /> }];
  account.push({ to: '/credits', label: 'Credits', icon: <Info /> });

  const log_out = (): void => {
    clear_session();
    toast('You are logged out');
    navigate('/');
  };

  return (
    <Sidebar aria-label="Main">
      <SidebarHeader>
        <Link to="/" className="flex h-9 items-center rounded-sm px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="WikiRun home">
          <BrandMark />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <NavGroup entries={play} />
        <NavGroup label="Community" entries={community} />
        <NavGroup label="My account" entries={account} />
      </SidebarContent>
      {user ? (
        <SidebarFooter>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarSwitcher
                variant="full"
                leading={
                  <PlayerAvatar
                    size="sm"
                    nickname={user.nickname}
                    display_name={profile.data?.display_name}
                    avatar_url={profile.data?.avatar_url}
                    accent_color={profile.data?.accent_color}
                  />
                }
                title={profile.data?.display_name || user.nickname}
                subtitle={profile.data ? `Level ${profile.data.level} · @${user.nickname}` : `@${user.nickname}`}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              <DropdownMenuItem asChild>
                <Link to={`/u/${encodeURIComponent(user.nickname)}`}><User /> View profile</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/me/settings"><GearSix /> Customise profile</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={log_out}><SignOut /> Log out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      ) : null}
    </Sidebar>
  );
}

const titles: [RegExp, string][] = [
  [/^\/$/, 'Home'],
  [/^\/play\/daily/, 'Daily race'],
  [/^\/play\/practice/, 'Practice race'],
  [/^\/play\//, 'Race'],
  [/^\/result\//, 'Race result'],
  [/^\/arena\/match/, 'Ranked match'],
  [/^\/arena\/replay/, 'Match replay'],
  [/^\/arena/, 'Ranked'],
  [/^\/leaderboards/, 'Leaderboards'],
  [/^\/players/, 'Players'],
  [/^\/u\//, 'Profile'],
  [/^\/me\/settings/, 'Settings'],
  [/^\/missions/, 'Missions'],
  [/^\/achievements/, 'Achievements'],
  [/^\/credits/, 'Credits'],
  [/^\/login/, 'Log in'],
  [/^\/register/, 'Create account'],
];

function HeaderTools() {
  const user = use_auth();
  const profile = use_my_profile();
  return (
    <div className="ml-auto flex items-center gap-1">
      {user && profile.data ? (
        <Link
          to="/play/daily"
          className="mr-1 hidden items-center rounded-sm px-2.5 py-1 transition-colors hover:bg-muted sm:inline-flex"
          aria-label="Your daily streak"
        >
          <StreakDisplay size="sm" current={profile.data.stats.current_daily_streak} last_daily_date={profile.data.stats.last_daily_date} />
        </Link>
      ) : null}
      <ThemeToggle />
      {!user ? (
        <>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/login">Log in</Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/register">Sign up</Link>
          </Button>
        </>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const title = titles.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'WikiRun';
  return (
    <Layout fit="viewport">
      <LayoutSidebar>
        <SiteSidebar />
      </LayoutSidebar>
      <LayoutContent>
        <LayoutMobileBar className="shrink-0">
          <LayoutMobileSidebar>
            <SiteSidebar />
          </LayoutMobileSidebar>
          <Link to="/" aria-label="WikiRun home">
            <BrandMark />
          </Link>
        </LayoutMobileBar>
        <LayoutHeader>
          <LayoutSidebarTrigger />
          <span className="text-sm font-medium text-foreground">{title}</span>
          <HeaderTools />
        </LayoutHeader>
        {children}
      </LayoutContent>
    </Layout>
  );
}

