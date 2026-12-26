import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Droplets,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  UserRound
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PatientAvatar,
  Spinner,
  Tabs
} from "../../components/ui";
import { patientApi } from "../../services/api";
import { ageFromDate, errorMessage, formatDate } from "../../utils/format";
import PatientCardPanel from "./patient/PatientCardPanel";
import EditPatientDialog from "./patient/EditPatientDialog";
import RecordsPanel from "./patient/RecordsPanel";
import ReportsPanel from "./patient/ReportsPanel";
import PrescriptionsPanel from "./patient/PrescriptionsPanel";
import AppointmentsPanel from "./patient/AppointmentsPanel";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "records", label: "Records" },
  { id: "reports", label: "Reports" },
  { id: "prescriptions", label: "Prescriptions" },
  { id: "appointments", label: "Appointments" }
];

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const patientId = id ?? "";
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") ?? "overview";
  const [editOpen, setEditOpen] = useState(false);

  const patient = useQuery({
    queryKey: ["patient", patientId],
    queryFn: () => patientApi.get(patientId),
    enabled: Boolean(patientId)
  });

  const records = useQuery({
    queryKey: ["patient", patientId, "records"],
    queryFn: () => patientApi.records(patientId),
    enabled: Boolean(patientId)
  });

  const reports = useQuery({
    queryKey: ["patient", patientId, "reports"],
    queryFn: () => patientApi.reports(patientId),
    enabled: Boolean(patientId)
  });

  const prescriptions = useQuery({
    queryKey: ["patient", patientId, "prescriptions"],
    queryFn: () => patientApi.prescriptions(patientId),
    enabled: Boolean(patientId)
  });

  if (patient.isError) {
    return (
      <div className="space-y-4">
        <Link
          to="/app/patients"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-500 hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to patients
        </Link>
        <Alert>{errorMessage(patient.error)}</Alert>
      </div>
    );
  }

  if (patient.isLoading || !patient.data) {
    return <Spinner label="Loading patient file…" />;
  }

  const data = patient.data.patient;
  const recordCount = records.data?.records.length ?? 0;
  const reportCount = reports.data?.reports.length ?? 0;
  const prescriptionCount = prescriptions.data?.prescriptions.length ?? 0;

  const setTab = (tab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const tabItems = TABS.map((tab) =>
    tab.id === "records"
      ? { ...tab, count: recordCount }
      : tab.id === "reports"
        ? { ...tab, count: reportCount }
        : tab.id === "prescriptions"
          ? { ...tab, count: prescriptionCount }
          : tab
  );

  return (
    <div className="space-y-6">
      <Link
        to="/app/patients"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-navy-500 transition hover:text-navy-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to patients
      </Link>

      <div className="rounded-2xl border border-navy-900/10 bg-white p-5 shadow-[0_18px_50px_-45px_rgba(8,26,47,0.8)]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <PatientAvatar name={data.fullName} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-navy-950">
                  {data.fullName}
                </h1>
                <Badge tone="navy">{data.patientCode}</Badge>
                <Badge tone="green">
                  <ShieldCheck className="h-3 w-3" />
                  Active
                </Badge>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-navy-500">
                <span>
                  {ageFromDate(data.dateOfBirth) ?? "—"} years
                </span>
                <span className="capitalize">{data.sex ?? "—"}</span>
                <span className="inline-flex items-center gap-1">
                  <Droplets className="h-3 w-3 text-rose-500" />
                  {data.bloodGroup}
                </span>
                <span>Born {formatDate(data.dateOfBirth)}</span>
              </div>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setEditOpen(true)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit details
          </Button>
        </div>
      </div>

      <Tabs items={tabItems} value={activeTab} onChange={setTab} />

      {activeTab === "overview" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-4">
            <Card>
              <h2 className="text-sm font-semibold text-navy-900">
                Patient details
              </h2>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                {[
                  {
                    icon: Phone,
                    label: "Phone",
                    value: data.phone ?? "Not provided"
                  },
                  {
                    icon: Mail,
                    label: "Email",
                    value: data.email ?? "Not provided"
                  },
                  {
                    icon: MapPin,
                    label: "Address",
                    value: data.address ?? "Not provided"
                  },
                  {
                    icon: UserRound,
                    label: "Emergency contact",
                    value: data.emergencyContactName
                      ? `${data.emergencyContactName}${
                          data.emergencyContactPhone
                            ? ` · ${data.emergencyContactPhone}`
                            : ""
                        }`
                      : "Not provided"
                  }
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl bg-navy-50/60 px-3.5 py-3"
                    >
                      <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-navy-400">
                        <Icon className="h-3 w-3" />
                        {item.label}
                      </dt>
                      <dd className="mt-1 text-sm text-navy-800">{item.value}</dd>
                    </div>
                  );
                })}
              </dl>
            </Card>

            <Card>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Known allergies
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.allergies.length > 0 ? (
                  data.allergies.map((allergy) => (
                    <span
                      key={allergy}
                      className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"
                    >
                      {allergy}
                    </span>
                  ))
                ) : (
                  <p className="text-sm text-navy-500">
                    No allergies recorded.
                  </p>
                )}
              </div>
            </Card>

            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  label: "Records",
                  value: recordCount,
                  icon: CalendarDays,
                  tab: "records"
                },
                {
                  label: "Reports",
                  value: reportCount,
                  icon: MapPin,
                  tab: "reports"
                },
                {
                  label: "Prescriptions",
                  value: prescriptionCount,
                  icon: Droplets,
                  tab: "prescriptions"
                }
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setTab(item.tab)}
                  className="rounded-2xl border border-navy-900/10 bg-white p-4 text-left transition hover:border-cyan-600/30 hover:bg-cyan-50/30"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">
                    {item.label}
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-navy-950">
                    {item.value}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {patient.data.canManageQrCard ? (
            <PatientCardPanel patient={data} />
          ) : (
            <Card>
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-navy-50 text-navy-500">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-navy-900">
                    Identity card
                  </h2>
                  <p className="text-xs text-navy-500">
                    Managed by the patient&apos;s creator
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm text-navy-500">
                The QR identity card can be viewed or rotated only by the doctor
                who created this patient or an administrator.
              </p>
            </Card>
          )}
        </div>
      ) : activeTab === "records" ? (
        <RecordsPanel patientId={patientId} />
      ) : activeTab === "reports" ? (
        <ReportsPanel patientId={patientId} />
      ) : activeTab === "prescriptions" ? (
        <PrescriptionsPanel patientId={patientId} />
      ) : activeTab === "appointments" ? (
        <AppointmentsPanel patientId={patientId} />
      ) : (
        <EmptyState
          title="Unknown tab"
          description="Choose a section from the tabs above."
          action={
            <Button size="sm" variant="secondary" onClick={() => setTab("overview")}>
              Back to overview
            </Button>
          }
        />
      )}

      <EditPatientDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        patient={data}
        onUpdated={() => {
          void patient.refetch();
        }}
      />
    </div>
  );
}
