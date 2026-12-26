import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { BrandLoader } from "../components/BrandLoader";
import { RequireAuth } from "../components/RequireAuth";
import DashboardLayout from "../layouts/DashboardLayout";
import PublicLayout from "../layouts/PublicLayout";
import LandingPage from "../pages/LandingPage";
import LoginPage from "../pages/LoginPage";
import NotFoundPage from "../pages/NotFoundPage";
import RegisterPatientPage from "../pages/RegisterPatientPage";

const AdminApplicationsPage = lazy(() => import("../pages/admin/AdminApplicationsPage"));
const AdminAppointmentsPage = lazy(
  () => import("../pages/admin/AdminAppointmentsPage")
);
const AdminAuditLogsPage = lazy(
  () => import("../pages/admin/AdminAuditLogsPage")
);
const AdminDoctorsPage = lazy(() => import("../pages/admin/AdminDoctorsPage"));
const AdminOverviewPage = lazy(
  () => import("../pages/admin/AdminOverviewPage")
);
const AdminPatientsPage = lazy(
  () => import("../pages/admin/AdminPatientsPage")
);
const AdminQrPage = lazy(() => import("../pages/admin/AdminQrPage"));
const AdminRecordDetailPage = lazy(
  () => import("../pages/admin/AdminRecordDetailPage")
);
const AdminRecordsPage = lazy(() => import("../pages/admin/AdminRecordsPage"));
const AdminReportsPage = lazy(() => import("../pages/admin/AdminReportsPage"));
const AdminSettingsPage = lazy(
  () => import("../pages/admin/AdminSettingsPage")
);
const AppointmentsPage = lazy(() => import("../pages/doctor/AppointmentsPage"));
const AvailabilityPage = lazy(() => import("../pages/doctor/AvailabilityPage"));
const DoctorApplyPage = lazy(() => import("../pages/DoctorApplyPage"));
const DoctorApplicationStatusPage = lazy(() => import("../pages/DoctorApplicationStatusPage"));
const DoctorOverviewPage = lazy(
  () => import("../pages/doctor/DoctorOverviewPage")
);
const HistoryPage = lazy(() => import("../pages/doctor/HistoryPage"));
const NewPatientPage = lazy(() => import("../pages/doctor/NewPatientPage"));
const PatientDetailPage = lazy(
  () => import("../pages/doctor/PatientDetailPage")
);
const PatientsPage = lazy(() => import("../pages/doctor/PatientsPage"));
const DoctorProfilePage = lazy(() => import("../pages/doctor/ProfilePage"));
const ScanPage = lazy(() => import("../pages/doctor/ScanPage"));
const PatientAppointmentsPage = lazy(
  () => import("../pages/patient/PatientAppointmentsPage")
);
const PatientCardPage = lazy(
  () => import("../pages/patient/PatientCardPage")
);
const PatientDashboardPage = lazy(
  () => import("../pages/patient/PatientDashboardPage")
);
const PatientPrescriptionsPage = lazy(
  () => import("../pages/patient/PatientPrescriptionsPage")
);
const PatientProfilePage = lazy(
  () => import("../pages/patient/PatientProfilePage")
);
const PatientRecordDetailPage = lazy(
  () => import("../pages/patient/PatientRecordDetailPage")
);
const PatientRecordsPage = lazy(
  () => import("../pages/patient/PatientRecordsPage")
);
const PatientReportsPage = lazy(
  () => import("../pages/patient/PatientReportsPage")
);
const PatientSettingsPage = lazy(
  () => import("../pages/patient/PatientSettingsPage")
);

function RouteFallback() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <BrandLoader label="Loading…" />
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
          <Route path="/doctor-apply" element={<DoctorApplyPage />} />
          <Route path="/doctor-application/status" element={<DoctorApplicationStatusPage />} />
          <Route path="/doctor-application/verify-email" element={<DoctorApplicationStatusPage verifyMode />} />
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
          <Route path="profile" element={<DoctorProfilePage />} />
        </Route>

        <Route
          path="/admin"
          element={
            <RequireAuth role="admin">
              <DashboardLayout role="admin" />
            </RequireAuth>
          }
        >
          <Route index element={<AdminOverviewPage />} />
          <Route path="applications" element={<AdminApplicationsPage />} />
          <Route path="doctors" element={<AdminDoctorsPage />} />
          <Route path="patients" element={<AdminPatientsPage />} />
          <Route path="records" element={<AdminRecordsPage />} />
          <Route path="records/:id" element={<AdminRecordDetailPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="qr" element={<AdminQrPage />} />
          <Route path="appointments" element={<AdminAppointmentsPage />} />
          <Route path="audit-logs" element={<AdminAuditLogsPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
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
          <Route path="profile" element={<PatientProfilePage />} />
          <Route path="records" element={<PatientRecordsPage />} />
          <Route path="records/:id" element={<PatientRecordDetailPage />} />
          <Route path="reports" element={<PatientReportsPage />} />
          <Route
            path="prescriptions"
            element={<PatientPrescriptionsPage />}
          />
          <Route path="appointments" element={<PatientAppointmentsPage />} />
          <Route path="card" element={<PatientCardPage />} />
          <Route path="settings" element={<PatientSettingsPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
