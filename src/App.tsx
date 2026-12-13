import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import TraineeDashboard from './pages/TraineeDashboard';
import TraineeTasksPage from './pages/trainee/TasksPage';
import TraineeEventsPage from './pages/trainee/EventsPage';
import TraineeSessionsPage from './pages/trainee/SessionsPage';
import TraineeProgressPage from './pages/trainee/ProgressPage';
import AdminLayout from './pages/admin/AdminLayout';
import Overview from './pages/admin/Overview';
import Tasks from './pages/admin/Tasks';
import TaskStatus from './pages/admin/TaskStatus';
import Trainees from './pages/admin/Trainees';
import ReviewQueue from './pages/admin/ReviewQueue';
import ReviewDetail from './pages/admin/ReviewDetail';
import Events from './pages/admin/Events';
import Progress from './pages/admin/Progress';
import Leaderboard from './pages/admin/Leaderboard';
import Activity from './pages/admin/Activity';
import Settings from './pages/admin/Settings';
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
              <Route path="leaderboard" element={<Leaderboard />} />
              <Route path="activity" element={<Activity />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
