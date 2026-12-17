import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
const Login = lazy(() => import('./pages/Login'));
const TraineeDashboard = lazy(() => import('./pages/TraineeDashboard'));
const TraineeTasksPage = lazy(() => import('./pages/trainee/TasksPage'));
const TraineeEventsPage = lazy(() => import('./pages/trainee/EventsPage'));
const TraineeSessionsPage = lazy(() => import('./pages/trainee/SessionsPage'));
const TraineeSpeechesPage = lazy(() => import('./pages/trainee/SpeechesPage'));
const TraineeProgressPage = lazy(() => import('./pages/trainee/ProgressPage'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const Overview = lazy(() => import('./pages/admin/Overview'));
const Tasks = lazy(() => import('./pages/admin/Tasks'));
const TaskStatus = lazy(() => import('./pages/admin/TaskStatus'));
const Trainees = lazy(() => import('./pages/admin/Trainees'));
const ReviewQueue = lazy(() => import('./pages/admin/ReviewQueue'));
const ReviewDetail = lazy(() => import('./pages/admin/ReviewDetail'));
const Events = lazy(() => import('./pages/admin/Events'));
const Progress = lazy(() => import('./pages/admin/Progress'));
const Scoring = lazy(() => import('./pages/admin/Scoring'));
const Leaderboard = lazy(() => import('./pages/admin/Leaderboard'));
const Settings = lazy(() => import('./pages/admin/Settings'));
import { useAuth } from './contexts/AuthContext';
import { Spinner } from './components/ui';

function RoleRedirect() {
  const { session, profile, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Loading…" />
      </div>
    );
  }
  if (!session || !profile) return <Navigate to="/login" replace />;
  return <Navigate to={profile.role === 'admin' ? '/admin' : '/trainee'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Spinner label="Loading page…" /></div>}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<RoleRedirect />} />
            <Route
              path="/trainee"
              element={
                <ProtectedRoute role="trainee">
                  <TraineeDashboard />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="tasks" replace />} />
              <Route path="tasks" element={<TraineeTasksPage />} />
              <Route path="events" element={<TraineeEventsPage />} />
              <Route path="sessions" element={<TraineeSessionsPage />} />
              <Route path="speeches" element={<TraineeSpeechesPage />} />
              <Route path="progress" element={<TraineeProgressPage />} />
            </Route>
            <Route
              path="/admin"
              element={
                <ProtectedRoute role="admin">
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Overview />} />
              <Route path="tasks" element={<Tasks />} />
              <Route path="tasks/:taskId" element={<TaskStatus />} />
              <Route path="trainees" element={<Trainees />} />
              <Route path="review" element={<ReviewQueue />} />
              <Route path="review/:submissionId" element={<ReviewDetail />} />
              <Route path="events" element={<Events pageType="event" />} />
              <Route path="sessions" element={<Events pageType="session" />} />
              <Route path="speeches" element={<Events pageType="speech" />} />
              <Route path="announcements" element={<Events pageType="announcement" />} />
              <Route path="progress" element={<Progress />} />
              <Route path="scoring" element={<Scoring />} />
              <Route path="leaderboard" element={<Leaderboard />} />
              <Route path="activity" element={<Navigate to="/admin" replace />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
