import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { set_unauthorized_handler } from './api/api_client';
import { AppShell } from './components/app/app_shell';
import { use_auth } from './hooks/use_auth';
import { HomePage } from './pages/home_page';

const PlayPage = lazy(() => import('./pages/play_page').then((module) => ({ default: module.PlayPage })));
const ResultPage = lazy(() => import('./pages/result_page').then((module) => ({ default: module.ResultPage })));
const ReplayPage = lazy(() => import('./pages/replay_page').then((module) => ({ default: module.ReplayPage })));
const LoginPage = lazy(() => import('./pages/auth_pages').then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth_pages').then((module) => ({ default: module.RegisterPage })));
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

export function App() {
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
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
