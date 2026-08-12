import { Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from '@/layouts/AppLayout';
import { ProtectedRoute, AdminRoute } from '@/components/ProtectedRoute';
import Login from '@/pages/Login';
import Dashboard from '@/pages/Dashboard';
import Projects from '@/pages/Projects';
import ProjectDetail from '@/pages/ProjectDetail';
import Specifications from '@/pages/Specifications';
import RateAnalysis from '@/pages/RateAnalysis';
import Analytics from '@/pages/Analytics';
import ReferenceData from '@/pages/ReferenceData';
import Users from '@/pages/Users';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/specifications" element={<Specifications />} />
          <Route path="/rate-analysis" element={<RateAnalysis />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/reference-data" element={<ReferenceData />} />
          <Route element={<AdminRoute />}>
            <Route path="/users" element={<Users />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
