import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { set_unauthorized_handler } from './api/api_client';
import { AppShell } from './components/app/app_shell';
import { use_auth } from './hooks/use_auth';
import { HomePage } from './pages/home_page';
import { shows_landing } from './shared/landing_route';

const LandingPage = lazy(() => import('./pages/landing_page').then((module) => ({ default: module.LandingPage })));
const PlayPage = lazy(() => import('./pages/play_page').then((module) => ({ default: module.PlayPage })));
const ResultPage = lazy(() => import('./pages/result_page').then((module) => ({ default: module.ResultPage })));
const ReplayPage = lazy(() => import('./pages/replay_page').then((module) => ({ default: module.ReplayPage })));
const LeaderboardsPage = lazy(() => import('./pages/leaderboards_page').then((module) => ({ default: module.LeaderboardsPage })));
const PlayersPage = lazy(() => import('./pages/players_page').then((module) => ({ default: module.PlayersPage })));
const ProfilePage = lazy(() => import('./pages/profile_page').then((module) => ({ default: module.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/settings_page').then((module) => ({ default: module.SettingsPage })));
const MissionsPage = lazy(() => import('./pages/missions_page').then((module) => ({ default: module.MissionsPage })));
const AchievementsPage = lazy(() => import('./pages/achievements_page').then((module) => ({ default: module.AchievementsPage })));
const LoginPage = lazy(() => import('./pages/auth_pages').then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth_pages').then((module) => ({ default: module.RegisterPage })));
const CreditsPage = lazy(() => import('./pages/credits_page').then((module) => ({ default: module.CreditsPage })));
const ArenaPage = lazy(() => import('./pages/arena_page').then((module) => ({ default: module.ArenaPage })));
const ArenaMatchPage = lazy(() => import('./pages/arena_match_page').then((module) => ({ default: module.ArenaMatchPage })));
const ArenaReplayPage = lazy(() => import('./pages/arena_replay_page').then((module) => ({ default: module.ArenaReplayPage })));
const NotFoundPage = lazy(() => import('./pages/not_found_page').then((module) => ({ default: module.NotFoundPage })));

function RequireAuth({ children }: { children: ReactNode }) {
  const user = use_auth();
  const location = useLocation();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <>{children}</>;
}

function PageFallback() {
  return (
    <div className="grid min-h-[50vh] place-items-center text-muted-foreground">
      <Spinner />
    </div>
  );
}

function UnauthorizedBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    set_unauthorized_handler(() => {
      if (location.pathname.startsWith('/login') || location.pathname.startsWith('/register')) return;
      toast.info('Your session has ended. Please log in again.');
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
    });
  }, [navigate, location]);
  return null;
}

function ScrollReset() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

function LandingFallback() {
  return <div className="min-h-dvh bg-black" />;
}

export function App() {
  const user = use_auth();
  const { pathname } = useLocation();
  // Logged-out visitors at / (and everyone at /welcome) get the landing, outside the app shell.
  if (shows_landing(pathname, Boolean(user))) {
    return (
      <>
        <UnauthorizedBridge />
        <Suspense fallback={<LandingFallback />}>
          <LandingPage />
        </Suspense>
      </>
    );
  }
  return (
    <AppShell>
      <UnauthorizedBridge />
      <ScrollReset />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/play/:mode" element={<RequireAuth><PlayPage /></RequireAuth>} />
          <Route path="/result/:attempt_id" element={<RequireAuth><ResultPage /></RequireAuth>} />
          <Route path="/replay/:attempt_id" element={<ReplayPage />} />
          <Route path="/arena" element={<ArenaPage />} />
          <Route path="/arena/match/:match_id" element={<RequireAuth><ArenaMatchPage /></RequireAuth>} />
          <Route path="/arena/replay/:match_id" element={<ArenaReplayPage />} />
          <Route path="/leaderboards" element={<LeaderboardsPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/u/:nickname" element={<ProfilePage />} />
          <Route path="/me/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
          <Route path="/settings" element={<Navigate to="/me/settings" replace />} />
          <Route path="/missions" element={<RequireAuth><MissionsPage /></RequireAuth>} />
          <Route path="/achievements" element={<AchievementsPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/credits" element={<CreditsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
