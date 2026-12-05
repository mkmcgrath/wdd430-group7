import { lazy } from 'react';
import { Route, Routes } from 'react-router';
import HomePage from '../pages/HomePage';
import { Layout } from './Layout';

// §15.1: every route except Home is code-split into its own chunk (NFR-PERF-3).
const PracticePage = lazy(() => import('../pages/PracticePage'));
const RoomPage = lazy(() => import('../pages/RoomPage'));
const SavedRacePage = lazy(() => import('../pages/SavedRacePage'));
const StatsPage = lazy(() => import('../pages/StatsPage'));
const LoginPage = lazy(() => import('../pages/LoginPage'));
const RegisterPage = lazy(() => import('../pages/RegisterPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="practice" element={<PracticePage />} />
        <Route path="r/:code" element={<RoomPage />} />
        <Route path="races/:id" element={<SavedRacePage />} />
        {/* T-B-2 wraps this in <RequireAuth> (FR-AUTH-6). */}
        <Route path="stats" element={<StatsPage />} />
        {/* T-B-2 makes these two guest-only (logged in → "/"). */}
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
