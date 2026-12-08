
import { lazy } from 'react';
import { Route, Routes } from 'react-router';

import HomePage from '../pages/HomePage';
import { RequireAuth } from '../features/auth/RequireAuth';
import { Layout } from './Layout';

// Lazy-loaded pages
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

        {/* Protected route */}
        <Route element={<RequireAuth />}>
          <Route path="stats" element={<StatsPage />} />
        </Route>

        {/* Authentication pages */}
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
