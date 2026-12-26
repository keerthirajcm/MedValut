import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "../components/RequireAuth";
import { Spinner } from "../components/ui";
import DashboardLayout from "../layouts/DashboardLayout";
import PublicLayout from "../layouts/PublicLayout";
import LandingPage from "../pages/LandingPage";
import LoginPage from "../pages/LoginPage";
import NotFoundPage from "../pages/NotFoundPage";
import RegisterPatientPage from "../pages/RegisterPatientPage";

const AdminRecordDetailPage = lazy(
  () => import("../pages/admin/AdminRecordDetailPage")
);
const AdminRecordsPage = lazy(() => import("../pages/admin/AdminRecordsPage"));
const AppointmentsPage = lazy(() => import("../pages/doctor/AppointmentsPage"));
const AvailabilityPage = lazy(() => import("../pages/doctor/AvailabilityPage"));
const DoctorOverviewPage = lazy(
  () => import("../pages/doctor/DoctorOverviewPage")
);
const HistoryPage = lazy(() => import("../pages/doctor/HistoryPage"));
const NewPatientPage = lazy(() => import("../pages/doctor/NewPatientPage"));
const PatientDetailPage = lazy(
  () => import("../pages/doctor/PatientDetailPage")
);
const PatientsPage = lazy(() => import("../pages/doctor/PatientsPage"));
const ScanPage = lazy(() => import("../pages/doctor/ScanPage"));
const PatientDashboardPage = lazy(
  () => import("../pages/patient/PatientDashboardPage")
);
const PatientRecordDetailPage = lazy(
  () => import("../pages/patient/PatientRecordDetailPage")
);

function RouteFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <Spinner label="Loading…" />
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPatientPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route
          path="/app"
          element={
            <RequireAuth role="doctor">
              <DashboardLayout role="doctor" />
            </RequireAuth>
          }
        >
          <Route index element={<DoctorOverviewPage />} />
          <Route path="patients" element={<PatientsPage />} />
          <Route path="patients/new" element={<NewPatientPage />} />
          <Route path="patients/:id" element={<PatientDetailPage />} />
          <Route path="scan" element={<ScanPage />} />
          <Route path="appointments" element={<AppointmentsPage />} />
          <Route path="availability" element={<AvailabilityPage />} />
          <Route path="history" element={<HistoryPage />} />
        </Route>

        <Route
          path="/admin"
          element={
            <RequireAuth role="admin">
              <DashboardLayout role="admin" />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/admin/records" replace />} />
          <Route path="records" element={<AdminRecordsPage />} />
          <Route path="records/:id" element={<AdminRecordDetailPage />} />
        </Route>

        <Route
          path="/portal"
          element={
            <RequireAuth role="patient">
              <DashboardLayout role="patient" />
            </RequireAuth>
          }
        >
          <Route index element={<PatientDashboardPage />} />
          <Route path="records/:id" element={<PatientRecordDetailPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
