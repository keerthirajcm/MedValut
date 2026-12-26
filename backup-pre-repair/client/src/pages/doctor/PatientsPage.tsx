import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, UserPlus, Users } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  PatientAvatar,
  Spinner
} from "../../components/ui";
import { patientApi } from "../../services/api";
import { ageFromDate, errorMessage, formatDate } from "../../utils/format";

export default function PatientsPage() {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  const patients = useQuery({
    queryKey: ["patients", deferredSearch],
    queryFn: () => patientApi.list(deferredSearch || undefined)
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient registry"
        title="Patients"
        description="Everyone who has granted you access, created by you, or shares an appointment with you."
        actions={
          <Link to="/app/patients/new">
            <Button>
              <UserPlus className="h-4 w-4" />
              Register patient
            </Button>
          </Link>
        }
      />

      <Card className="p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or medical ID…"
            className="pl-10"
            aria-label="Search patients"
          />
        </div>
      </Card>

      {patients.isError ? (
        <Alert>{errorMessage(patients.error)}</Alert>
      ) : patients.isLoading ? (
        <Spinner label="Loading patients…" />
      ) : patients.data && patients.data.patients.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {patients.data.patients.map((patient) => (
            <Link
              key={patient.id}
              to={`/app/patients/${patient.id}`}
              className="group rounded-2xl border border-navy-900/10 bg-white p-5 shadow-[0_18px_50px_-45px_rgba(8,26,47,0.8)] transition hover:-translate-y-0.5 hover:border-cyan-600/30"
            >
              <div className="flex items-start gap-3">
                <PatientAvatar name={patient.fullName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-navy-950">
                    {patient.fullName}
                  </p>
                  <p className="truncate text-xs text-navy-500">
                    {patient.patientCode}
                  </p>
                </div>
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                  {patient.bloodGroup ?? "—"}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-navy-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-wide text-navy-400">
                    Age
                  </p>
                  <p className="mt-0.5 font-semibold text-navy-800">
                    {ageFromDate(patient.dateOfBirth) ?? "—"} yrs
                  </p>
                </div>
                <div className="rounded-lg bg-navy-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-wide text-navy-400">
                    Sex
                  </p>
                  <p className="mt-0.5 font-semibold capitalize text-navy-800">
                    {patient.sex}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-navy-400">
                <span>Registered {formatDate(patient.createdAt)}</span>
                <span className="font-semibold text-cyan-700 opacity-0 transition group-hover:opacity-100">
                  Open →
                </span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          title={search ? "No matching patients" : "No patients yet"}
          description={
            search
              ? "Try a different name or medical ID."
              : "Register the first patient to issue their MedVault identity card."
          }
          action={
            search ? (
              <Button variant="secondary" size="sm" onClick={() => setSearch("")}>
                Clear search
              </Button>
            ) : (
              <Link to="/app/patients/new">
                <Button size="sm">
                  <Users className="h-4 w-4" />
                  Register patient
                </Button>
              </Link>
            )
          }
        />
      )}
    </div>
  );
}
