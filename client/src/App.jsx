import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

// Layouts & Route Protection
import DashboardLayout from './layouts/DashboardLayout';
import ProtectedRoute from './routes/ProtectedRoute';

// Public Pages
import Login from './pages/public/Login';
import Register from './pages/public/Register';
import DriverRegister from './pages/public/DriverRegister';
import ForgotPassword from './pages/public/ForgotPassword';
import About from './pages/public/About';

// Student Pages
import StudentDashboard from './pages/student/StudentDashboard';
import LiveBusTracking from './pages/student/LiveBusTracking';
import MyRoute from './pages/student/MyRoute';
import MyAttendance from './pages/student/MyAttendance';
import StudentNotifications from './pages/student/StudentNotifications';
import StudentProfile from './pages/student/StudentProfile';

// Driver Pages
import DriverDashboard from './pages/driver/DriverDashboard';
import LiveLocationSharing from './pages/driver/LiveLocationSharing';
import AssignedRoute from './pages/driver/AssignedRoute';
import TripHistory from './pages/driver/TripHistory';
import DriverProfile from './pages/driver/DriverProfile';

// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard';
import LiveFleetMonitoring from './pages/admin/LiveFleetMonitoring';
import StudentManagement from './pages/admin/StudentManagement';
import DriverManagement from './pages/admin/DriverManagement';
import BusManagement from './pages/admin/BusManagement';
import RouteManagement from './pages/admin/RouteManagement';
import StopManagement from './pages/admin/StopManagement';
import TripManagement from './pages/admin/TripManagement';
import ScheduleManagement from './pages/admin/ScheduleManagement';
import AttendanceManagement from './pages/admin/AttendanceManagement';
import AdminNotifications from './pages/admin/AdminNotifications';
import ReportsAnalytics from './pages/admin/ReportsAnalytics';
import AdminSettings from './pages/admin/AdminSettings';

function RootRedirect() {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user.role === 'student') return <Navigate to="/student/dashboard" replace />;
  if (user.role === 'driver') return <Navigate to="/driver/dashboard" replace />;
  return <Navigate to="/admin/dashboard" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/register/driver" element={<DriverRegister />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/about" element={<About />} />

          {/* Student Routes */}
          <Route element={<ProtectedRoute allowedRoles={['student']} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/student/dashboard" element={<StudentDashboard />} />
              <Route path="/student/tracking" element={<LiveBusTracking />} />
              <Route path="/student/route" element={<MyRoute />} />
              <Route path="/student/attendance" element={<MyAttendance />} />
              <Route path="/student/notifications" element={<StudentNotifications />} />
              <Route path="/student/profile" element={<StudentProfile />} />
            </Route>
          </Route>

          {/* Driver Routes */}
          <Route element={<ProtectedRoute allowedRoles={['driver']} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/driver/dashboard" element={<DriverDashboard />} />
              <Route path="/driver/tracking" element={<LiveLocationSharing />} />
              <Route path="/driver/route" element={<AssignedRoute />} />
              <Route path="/driver/history" element={<TripHistory />} />
              <Route path="/driver/profile" element={<DriverProfile />} />
            </Route>
          </Route>

          {/* Admin Routes */}
          <Route element={<ProtectedRoute allowedRoles={['admin', 'superadmin']} />}>
            <Route element={<DashboardLayout />}>
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/fleet" element={<LiveFleetMonitoring />} />
              <Route path="/admin/students" element={<StudentManagement />} />
              <Route path="/admin/drivers" element={<DriverManagement />} />
              <Route path="/admin/buses" element={<BusManagement />} />
              <Route path="/admin/routes" element={<RouteManagement />} />
              <Route path="/admin/stops" element={<StopManagement />} />
              <Route path="/admin/trips" element={<TripManagement />} />
              <Route path="/admin/schedules" element={<ScheduleManagement />} />
              <Route path="/admin/attendance" element={<AttendanceManagement />} />
              <Route path="/admin/notifications" element={<AdminNotifications />} />
              <Route path="/admin/reports" element={<ReportsAnalytics />} />
              <Route path="/admin/settings" element={<AdminSettings />} />
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}
