import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RouteGuard } from './components/RouteGuard';
import { AuthProvider } from './contexts/AuthContext';
import { AcceptInvitePage } from './pages/AcceptInvitePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { EmployeeDashboardPage } from './pages/EmployeeDashboardPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { WorkspaceStubPage } from './pages/WorkspaceStubPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/accept-invite" element={<AcceptInvitePage />} />

            <Route
              path="/admin/*"
              element={
                <RouteGuard area="admin">
                  <AdminDashboardPage />
                </RouteGuard>
              }
            />

            <Route
              path="/employee/dashboard"
              element={
                <RouteGuard area="employee">
                  <EmployeeDashboardPage />
                </RouteGuard>
              }
            />

            <Route
              path="/workspace/:divisionId/*"
              element={
                <RouteGuard area="workspace">
                  <WorkspaceStubPage />
                </RouteGuard>
              }
            />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
