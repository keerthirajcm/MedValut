import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  CalendarDays,
  FileLock2,
  FileText,
  Pill,
  QrCode,
  Stethoscope,
  Users
} from "lucide-react";
import {
  Alert,
  Card,
  PageHeader,
  Spinner,
  StatCard
} from "../../components/ui";
import { adminApi } from "../../services/api";
import { errorMessage } from "../../utils/format";

const QUICK_LINKS = [
  {
    to: "/admin/doctors",
    label: "Doctor management",
    description: "Browse registered clinicians",
    icon: Stethoscope
  },
  {
    to: "/admin/patients",
    label: "Patient management",
    description: "All patient identities",
    icon: Users
  },
  {
    to: "/admin/records",
    label: "Medical records",
    description: "Read-only finalized records",
    icon: FileLock2
  },
  {
    to: "/admin/reports",
    label: "Reports",
    description: "Uploaded imaging and labs",
    icon: FileText
  },
  {
    to: "/admin/qr",
    label: "QR management",
    description: "Rotate, revoke, and audit tokens",
    icon: QrCode
  },
  {
    to: "/admin/appointments",
    label: "Appointments",
    description: "Monitor bookings across doctors",
    icon: CalendarDays
  },
  {
    to: "/admin/audit-logs",
    label: "Audit logs",
    description: "Append-only access trail",
    icon: Activity
  }
];

export default function AdminOverviewPage() {
  const overview = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: adminApi.overview
  });

  if (overview.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Administration" title="Overview" />
        <Alert>{errorMessage(overview.error)}</Alert>
      </div>
    );
  }

  if (overview.isLoading || !overview.data) {
    return <Spinner label="Loading administration overview…" />;
  }

  const stats = overview.data.stats;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Overview"
        description="Live, database-derived health of the MedVault platform."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Doctors"
          value={stats.doctors}
          icon={<Stethoscope className="h-4 w-4" />}
        />
        <StatCard
          label="Patients"
          value={stats.patients}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Finalized records"
          value={stats.finalizedRecords}
          hint={`${stats.draftRecords} draft`}
          icon={<FileLock2 className="h-4 w-4" />}
        />
        <StatCard
          label="Upcoming appointments"
          value={stats.upcomingAppointments}
          icon={<CalendarDays className="h-4 w-4" />}
        />
        <StatCard
          label="Reports"
          value={stats.reports}
          icon={<FileText className="h-4 w-4" />}
        />
        <StatCard
          label="Prescriptions"
          value={stats.prescriptions}
          icon={<Pill className="h-4 w-4" />}
        />
        <StatCard
          label="Active QR tokens"
          value={stats.activeQrTokens}
          icon={<QrCode className="h-4 w-4" />}
        />
        <StatCard
          label="Audit entries"
          value={stats.auditEntries}
          icon={<Activity className="h-4 w-4" />}
        />
      </div>

      <Card>
        <h2 className="text-sm font-semibold text-navy-900">Manage</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex items-start gap-3 rounded-xl border border-navy-900/8 px-4 py-3 transition hover:border-cyan-600/30 hover:bg-cyan-50/30"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-navy-900">
                    {item.label}
                  </span>
                  <span className="block text-xs text-navy-500">
                    {item.description}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
