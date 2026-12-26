import { useDeferredValue, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search, UserPlus, Users } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  PatientAvatar,
  Spinner
} from "../../components/ui";
import { ApiError, patientApi } from "../../services/api";
import { ageFromDate, errorMessage, formatDate } from "../../utils/format";

function lookupError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 400) {
      return error.message;
    }

    if (error.status === 404) {
      return "No patient was found with that patient ID. Check the ID on the card and try again.";
    }

    if (error.status === 403) {
      return "You do not have access to this patient yet. Scan their QR code to request temporary access.";
    }

    if (error.status === 401) {
      return "Your session has expired. Sign in again to continue.";
    }
  }

  return "The patient lookup could not be completed. Check your connection and try again.";
}

export default function PatientsPage() {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [lookupCode, setLookupCode] = useState("");

  const patients = useQuery({
    queryKey: ["patients", deferredSearch],
    queryFn: () => patientApi.list(deferredSearch || undefined)
  });

  const lookup = useMutation({
    mutationFn: (code: string) => patientApi.lookup(code)
  });

  const submitLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = lookupCode.trim();

    if (!code) {
      return;
    }

    lookup.mutate(code);
  };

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

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-navy-900">
              Find patient using Patient ID
            </h2>
            <p className="mt-1 text-xs text-navy-500">
              Enter the ID printed on the identity card (example: MV-2026-000003).
              Lookup shows identity details only; protected medical records require
              QR verification or an existing authorized treatment relationship.
            </p>
          </div>
          <Badge tone="slate">Patient ID</Badge>
        </div>

        <form className="mt-3 flex flex-wrap gap-2" onSubmit={submitLookup}>
          <Input
            value={lookupCode}
            onChange={(event) => setLookupCode(event.target.value.toUpperCase())}
            placeholder="MV-YYYY-NNNNNN"
            aria-label="Patient ID"
            className="min-w-[220px] flex-1 font-mono uppercase"
            maxLength={40}
          />
          <Button
            type="submit"
            loading={lookup.isPending}
            disabled={lookupCode.trim().length === 0}
          >
            <Search className="h-4 w-4" />
            Find patient
          </Button>
        </form>

        {lookup.isPending ? (
          <div className="mt-4">
            <Spinner label="Searching for patient..." />
          </div>
        ) : lookup.isError ? (
          <div className="mt-4">
            <Alert>{lookupError(lookup.error)}</Alert>
          </div>
        ) : lookup.data ? (
          <div className="mt-4 rounded-xl border border-navy-900/10 bg-navy-50/60 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <PatientAvatar name={lookup.data.patient.fullName} src={lookup.data.patient.photoUrl ?? undefined} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-navy-900">
                  {lookup.data.patient.fullName}
                </p>
                <p className="truncate font-mono text-xs text-navy-500">
                  {lookup.data.patient.patientCode}
                </p>
                <p className="mt-0.5 text-[11px] text-navy-400">
                  {ageFromDate(lookup.data.patient.dateOfBirth) ?? "—"} yrs · {lookup.data.patient.sex ?? "—"} · Registered {formatDate(lookup.data.patient.createdAt)}
                </p>
              </div>
              <Badge tone={lookup.data.hasClinicalAccess ? "emerald" : "amber"}>
                {lookup.data.hasClinicalAccess ? "Authorized" : "ID only"}
              </Badge>
            </div>
            {!lookup.data.hasClinicalAccess ? (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Patient found, but you do not have clinical access. Verify the patient&apos;s QR token/card to get temporary access before opening protected medical records.
              </p>
            ) : null}
            <div className="mt-3">
              {lookup.data.hasClinicalAccess ? (
                <Link to={`/app/patients/${lookup.data.patient.id}`}>
                  <Button size="sm" variant="secondary">Open patient</Button>
                </Link>
              ) : (
                <Link to="/app/scan">
                  <Button size="sm" variant="secondary">Verify QR for access</Button>
                </Link>
              )}
            </div>
          </div>
        ) : null}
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
