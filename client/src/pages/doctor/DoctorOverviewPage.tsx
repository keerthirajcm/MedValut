import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  FileLock2,
  FolderOpen,
  QrCode,
  ScanLine,
  UserPlus,
  Users
} from "lucide-react";
import { RecordRow } from "../../components/records";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner,
  StatCard
} from "../../components/ui";
import { doctorApi } from "../../services/api";
import { useCurrentUser, useSession } from "../../hooks/useSession";
import { errorMessage } from "../../utils/format";
import { refId, resolveRef } from "../../utils/refs";

export default function DoctorOverviewPage() {
  const overview = useQuery({
    queryKey: ["doctor", "overview"],
    queryFn: doctorApi.overview
  });

  const user = useCurrentUser();
  const { session } = useSession();
  const firstName = user?.name.split(" ")[0] ?? "doctor";
  const doctorId = session?.doctor?.doctorId;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Clinical workspace"
        title={`Good to see you, ${firstName}.`}
        description={`Your caseload, recent encounters, and the fastest routes into care.${
          doctorId ? ` Doctor ID: ${doctorId}.` : ""
        }`}
        actions={
          <>
            <Link to="/app/patients/new">
              <Button size="sm">
                <UserPlus className="h-4 w-4" />
                New patient
              </Button>
            </Link>
            <Link to="/app/scan">
              <Button size="sm" variant="secondary">
                <ScanLine className="h-4 w-4" />
                Scan QR
              </Button>
            </Link>
          </>
        }
      />

      {overview.isError ? (
        <Alert>{errorMessage(overview.error)}</Alert>
      ) : overview.isLoading ? (
        <Spinner label="Loading your workspace…" />
      ) : overview.data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Patients"
              value={overview.data.stats.patients}
              hint="In your accessible list"
              icon={<Users className="h-5 w-5" />}
            />
            <StatCard
              label="Finalized records"
              value={overview.data.stats.finalizedRecords}
              hint="Hash-sealed by you"
              icon={<FileLock2 className="h-5 w-5" />}
            />
            <StatCard
              label="Upcoming visits"
              value={overview.data.stats.upcomingAppointments}
              hint="Booked from today"
              icon={<CalendarDays className="h-5 w-5" />}
            />
            <StatCard
              label="Reports"
              value={overview.data.stats.reports}
              hint="Across accessible patients"
              icon={<FolderOpen className="h-5 w-5" />}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
            <Card>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-navy-900">
                    Recent encounters
                  </h2>
                  <p className="mt-0.5 text-xs text-navy-500">
                    Drafts and sealed records you authored.
                  </p>
                </div>
                <Link
                  to="/app/history"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-700 hover:text-cyan-800"
                >
                  Full history
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4 space-y-2">
                {overview.data.recentRecords.length === 0 ? (
                  <EmptyState
                    title="No encounters yet"
                    description="Register a patient and document the first visit to see it here."
                    action={
                      <Link to="/app/patients/new">
                        <Button size="sm" variant="secondary">
                          Register patient
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  overview.data.recentRecords.map((record) => {
                    const patient = resolveRef(record.patientId);
                    const id = patient?.id ?? refId(record.patientId);
                    return (
                      <RecordRow
                        key={record.id}
                        record={record}
                        showPatient
                        href={`/app/patients/${id}?tab=records`}
                      />
                    );
                  })
                )}
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="bg-navy-950 text-white">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300">
                  <QrCode className="h-5 w-5" />
                </span>
                <h2 className="mt-4 text-base font-semibold">
                  Patient at the desk?
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-navy-300">
                  Scan their MedVault card to open a time-boxed access grant and
                  jump straight into their timeline.
                </p>
                <Link to="/app/scan" className="mt-4 block">
                  <Button
                    size="sm"
                    className="w-full bg-white text-navy-950 hover:bg-cyan-50"
                  >
                    <ScanLine className="h-4 w-4" />
                    Open scanner
                  </Button>
                </Link>
              </Card>

              <Card>
                <h2 className="text-sm font-semibold text-navy-900">
                  Quick actions
                </h2>
                <div className="mt-3 space-y-1">
                  {[
                    {
                      to: "/app/patients",
                      label: "Find a patient",
                      icon: Users
                    },
                    {
                      to: "/app/appointments",
                      label: "Book an appointment",
                      icon: CalendarDays
                    },
                    {
                      to: "/app/availability",
                      label: "Edit clinic hours",
                      icon: CalendarDays
                    }
                  ].map((action) => {
                    const Icon = action.icon;
                    return (
                      <Link
                        key={action.to}
                        to={action.to}
                        className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-navy-50"
                      >
                        <Icon className="h-4 w-4 text-navy-400" />
                        {action.label}
                        <ArrowRight className="ml-auto h-3.5 w-3.5 text-navy-300" />
                      </Link>
                    );
                  })}
                </div>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
