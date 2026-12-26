import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, UserRound } from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  Input,
  PageHeader,
  PatientAvatar,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import { errorMessage, formatDate } from "../../utils/format";

export default function AdminPatientsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(search);

  const patients = useQuery({
    queryKey: ["admin", "patients", page, deferredSearch],
    queryFn: () => adminApi.patients(page, 25, deferredSearch || undefined)
  });

  const totalPages = patients.data
    ? Math.max(
        1,
        Math.ceil(patients.data.pagination.total / patients.data.pagination.limit)
      )
    : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Patient management"
        description="Every patient identity registered in MedVault."
      />

      <Card>
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
          <Input
            className="pl-9"
            placeholder="Search name, patient ID, phone…"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>

        {patients.isError ? (
          <div className="mt-4">
            <Alert>{errorMessage(patients.error)}</Alert>
          </div>
        ) : patients.isLoading ? (
          <Spinner label="Loading patients…" />
        ) : patients.data && patients.data.patients.length > 0 ? (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-navy-900/10 text-[10px] uppercase tracking-wide text-navy-400">
                    <th className="pb-2 pr-4 font-semibold">Patient</th>
                    <th className="pb-2 pr-4 font-semibold">Patient ID</th>
                    <th className="pb-2 pr-4 font-semibold">Contact</th>
                    <th className="pb-2 pr-4 font-semibold">Status</th>
                    <th className="pb-2 font-semibold">Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {patients.data.patients.map((patient) => (
                    <tr
                      key={patient.id}
                      className="border-b border-navy-900/5 last:border-0"
                    >
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <PatientAvatar name={patient.fullName} size="sm" />
                          <div>
                            <p className="font-semibold text-navy-900">
                              {patient.fullName}
                            </p>
                            <p className="text-xs text-navy-500">
                              {patient.sex ?? "—"} ·{" "}
                              {patient.bloodGroup ?? "—"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-navy-600">
                        {patient.patientCode}
                      </td>
                      <td className="py-3 pr-4 text-xs text-navy-600">
                        <p>{patient.phone ?? "No phone"}</p>
                        <p className="text-navy-400">
                          {patient.email ?? "No email"}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-col gap-1">
                          <Badge
                            tone={
                              patient.status === "active" ? "green" : "rose"
                            }
                          >
                            {patient.status}
                          </Badge>
                          <Badge tone={patient.hasAccount ? "cyan" : "slate"}>
                            {patient.hasAccount ? "Portal account" : "No account"}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3 text-xs text-navy-500">
                        {formatDate(patient.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-navy-500">
              <span>
                Page {patients.data.pagination.page} of {totalPages} ·{" "}
                {patients.data.pagination.total} patients
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="rounded-full border border-navy-900/10 px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-full border border-navy-900/10 px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-4">
            <EmptyState
              title="No patients found"
              description="Try a different search term."
              action={<UserRound className="h-5 w-5 text-navy-400" />}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
