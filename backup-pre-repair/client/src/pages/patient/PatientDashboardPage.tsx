import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Download,
  FileLock2,
  FileText,
  HeartPulse,
  IdCard,
  Pill,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import { RecordRow } from "../../components/records";
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  PageHeader,
  PatientAvatar,
  Spinner,
  StatCard,
  Tabs
} from "../../components/ui";
import { downloadUrl, patientPortalApi } from "../../services/api";
import { useSession } from "../../hooks/useSession";
import { errorMessage, formatDate, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

type PortalTab = "records" | "reports" | "prescriptions";

export default function PatientDashboardPage() {
  const { session } = useSession();
  const [tab, setTab] = useState<PortalTab>("records");

  const profile = useQuery({
    queryKey: ["patient-portal", "me"],
    queryFn: patientPortalApi.me
  });

  const records = useQuery({
    queryKey: ["patient-portal", "records"],
    queryFn: patientPortalApi.records
  });

  const reports = useQuery({
    queryKey: ["patient-portal", "reports"],
    queryFn: patientPortalApi.reports
  });

  const prescriptions = useQuery({
    queryKey: ["patient-portal", "prescriptions"],
    queryFn: patientPortalApi.prescriptions
  });

  if (profile.isError) {
    return (
      <div className="space-y-4">
        <PageHeader eyebrow="Patient portal" title="My health record" />
        <Alert>{errorMessage(profile.error)}</Alert>
      </div>
    );
  }

  if (profile.isLoading || !profile.data) {
    return <Spinner label="Loading your health record…" />;
  }

  const patient = profile.data.patient;
  const patientSession = session?.patient;
  const displayName = patientSession?.fullName ?? patient.fullName;
  const recordCount = records.data?.records.length ?? 0;
  const reportCount = reports.data?.reports.length ?? 0;
  const prescriptionCount = prescriptions.data?.prescriptions.length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title={`Welcome back, ${displayName.split(" ")[0]}`}
        description="Your finalized medical history, reports, and prescriptions. Clinical records are read-only."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Finalized records"
          value={recordCount}
          icon={<FileLock2 className="h-4 w-4" />}
        />
        <StatCard
          label="Reports"
          value={reportCount}
          icon={<FileText className="h-4 w-4" />}
        />
        <StatCard
          label="Prescriptions"
          value={prescriptionCount}
          icon={<Pill className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <div className="flex items-start gap-4">
            <PatientAvatar name={patient.fullName} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-navy-950">
                  {patient.fullName}
                </h2>
                <Badge tone="green">
                  <ShieldCheck className="h-3 w-3" />
                  Verified patient
                </Badge>
              </div>
              <p className="mt-0.5 text-sm font-medium text-navy-500">
                {patient.patientCode}
              </p>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                {[
                  ["Email", patient.email ?? "—"],
                  ["Mobile", patient.phone ?? "—"],
                  ["Date of birth", formatDate(patient.dateOfBirth)],
                  ["Blood group", patient.bloodGroup ?? "—"]
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-navy-50 px-2.5 py-2">
                    <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                      {label}
                    </dt>
                    <dd className="mt-0.5 truncate font-medium text-navy-800">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden bg-navy-950 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-cyan-400/20 blur-3xl"
          />
          <div className="relative">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-navy-300">
              <span className="inline-flex items-center gap-1.5">
                <IdCard className="h-3.5 w-3.5" />
                MedVault identity
              </span>
              <HeartPulse className="h-4 w-4 text-cyan-300" />
            </div>
            <p className="mt-4 text-lg font-semibold">{patient.fullName}</p>
            <p className="text-xs text-navy-300">{patient.patientCode}</p>
            <p className="mt-1 text-[11px] text-navy-400">
              Registered {formatDate(patient.createdAt)}
            </p>

            <div className="mt-4 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-[11px] leading-relaxed text-navy-200">
              <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                QR card protected
              </span>
              <p className="mt-1">
                Your QR identity card is shown only by the doctor who registered
                you or a MedVault administrator.
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Tabs
        items={[
          { id: "records", label: "Records", count: recordCount },
          { id: "reports", label: "Reports", count: reportCount },
          {
            id: "prescriptions",
            label: "Prescriptions",
            count: prescriptionCount
          }
        ]}
        value={tab}
        onChange={(id) => setTab(id as PortalTab)}
      />

      {tab === "records" ? (
        <Card>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-cyan-600" />
            <p className="text-xs text-navy-500">
              Only finalized records appear here. Draft notes stay in the
              clinical workspace.
            </p>
          </div>

          {records.isError ? (
            <div className="mt-4">
              <Alert>{errorMessage(records.error)}</Alert>
            </div>
          ) : records.isLoading ? (
            <Spinner label="Loading records…" />
          ) : records.data && records.data.records.length > 0 ? (
            <div className="mt-4 space-y-2">
              {records.data.records.map((record) => (
                <RecordRow
                  key={record.id}
                  record={record}
                  href={`/portal/records/${record.id}`}
                />
              ))}
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState
                title="No finalized records yet"
                description="When your care team finalizes an encounter, it will appear here."
              />
            </div>
          )}
        </Card>
      ) : null}

      {tab === "reports" ? (
        <Card>
          {reports.isError ? (
            <Alert>{errorMessage(reports.error)}</Alert>
          ) : reports.isLoading ? (
            <Spinner label="Loading reports…" />
          ) : reports.data && reports.data.reports.length > 0 ? (
            <div className="space-y-2">
              {reports.data.reports.map((report) => {
                const doctor = resolveRef(report.doctorId);
                return (
                  <div
                    key={report.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {report.category}
                      </p>
                      <p className="truncate text-xs text-navy-500">
                        {report.description}
                      </p>
                      <p className="mt-0.5 text-[11px] text-navy-400">
                        {doctor?.fullName ?? "Care team"} ·{" "}
                        {formatDateTime(report.uploadedAt)}
                      </p>
                    </div>
                    <a
                      href={downloadUrl(`/patient/reports/${report.id}/file`)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No reports yet"
              description="Imaging and lab reports shared by your care team will appear here."
            />
          )}
        </Card>
      ) : null}

      {tab === "prescriptions" ? (
        <Card>
          {prescriptions.isError ? (
            <Alert>{errorMessage(prescriptions.error)}</Alert>
          ) : prescriptions.isLoading ? (
            <Spinner label="Loading prescriptions…" />
          ) : prescriptions.data && prescriptions.data.prescriptions.length > 0 ? (
            <div className="space-y-2">
              {prescriptions.data.prescriptions.map((prescription) => {
                const doctor = resolveRef(prescription.doctorId);
                return (
                  <div
                    key={prescription.id}
                    className="rounded-xl border border-navy-900/8 px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-50 text-emerald-700">
                        <Pill className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-navy-900">
                          {prescription.type === "upload"
                            ? "Uploaded prescription"
                            : prescription.medicines
                                .map((medicine) => medicine.name)
                                .join(", ")}
                        </p>
                        <p className="text-[11px] text-navy-400">
                          {doctor?.fullName ?? "Care team"} ·{" "}
                          {formatDate(prescription.issuedAt)}
                        </p>
                      </div>
                      {prescription.fileId ? (
                        <a
                          href={downloadUrl(
                            `/patient/prescriptions/${prescription.id}/file`
                          )}
                          className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                      ) : null}
                    </div>

                    {prescription.medicines.length > 0 ? (
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {prescription.medicines.map((medicine, index) => (
                          <li
                            key={`${prescription.id}-${index}`}
                            className="rounded-lg bg-navy-50 px-3 py-2 text-xs"
                          >
                            <p className="font-semibold text-navy-800">
                              {medicine.name}
                            </p>
                            <p className="text-navy-500">
                              {medicine.dosage} · {medicine.frequency} ·{" "}
                              {medicine.duration}
                            </p>
                            {medicine.instructions ? (
                              <p className="mt-0.5 text-navy-400">
                                {medicine.instructions}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No prescriptions yet"
              description="Prescriptions issued by your care team will appear here."
            />
          )}
        </Card>
      ) : null}

      <p className="text-center text-xs text-navy-400">
        Looking for your QR card?{" "}
        <Link to="/portal" className="font-medium text-cyan-800">
          Only your registering doctor or an administrator can display it.
        </Link>
      </p>
    </div>
  );
}
