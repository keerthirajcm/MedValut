import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, Search, Stethoscope } from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import { errorMessage, formatDate, formatDateTime } from "../../utils/format";

export default function AdminDoctorsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<"name" | "doctorId">("doctorId");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const deferredSearch = useDeferredValue(search);

  const doctors = useQuery({
    queryKey: ["admin", "doctors", page, deferredSearch, sortBy, sortDir],
    queryFn: () =>
      adminApi.doctors(
        page,
        25,
        deferredSearch || undefined,
        sortBy,
        sortDir
      )
  });

  const totalPages = doctors.data
    ? Math.max(
        1,
        Math.ceil(doctors.data.pagination.total / doctors.data.pagination.limit)
      )
    : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Doctor management"
        description="Registered clinicians, their specializations, and account status."
      />

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
            <Input
              className="pl-9"
              placeholder="Search Doctor ID, name, specialization, license…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-navy-600">
            Sort by
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(event) => {
                const [nextBy, nextDir] = event.target.value.split(":") as [
                  "name" | "doctorId",
                  "asc" | "desc"
                ];
                setSortBy(nextBy);
                setSortDir(nextDir);
                setPage(1);
              }}
              className="rounded-lg border border-navy-900/10 bg-white px-3 py-2 text-sm font-medium text-navy-800"
            >
              <option value="doctorId:asc">Doctor ID (low to high)</option>
              <option value="doctorId:desc">Doctor ID (high to low)</option>
              <option value="name:asc">Name (A to Z)</option>
            </select>
          </label>
        </div>

        {doctors.isError ? (
          <div className="mt-4">
            <Alert>{errorMessage(doctors.error)}</Alert>
          </div>
        ) : doctors.isLoading ? (
          <Spinner label="Loading doctors…" />
        ) : doctors.data && doctors.data.doctors.length > 0 ? (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-navy-900/10 text-[10px] uppercase tracking-wide text-navy-400">
                    <th className="pb-2 pr-4 font-semibold">Doctor ID</th>
                    <th className="pb-2 pr-4 font-semibold">Doctor</th>
                    <th className="pb-2 pr-4 font-semibold">Specialization</th>
                    <th className="pb-2 pr-4 font-semibold">License</th>
                    <th className="pb-2 pr-4 font-semibold">Account</th>
                    <th className="pb-2 font-semibold">Last login</th>
                  </tr>
                </thead>
                <tbody>
                  {doctors.data.doctors.map((doctor) => (
                    <tr
                      key={doctor.id}
                      className="border-b border-navy-900/5 last:border-0"
                    >
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-cyan-800">
                        {doctor.doctorId ?? "Not assigned"}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy-900">
                          {doctor.fullName}
                        </p>
                        <p className="inline-flex items-center gap-1 text-xs text-navy-500">
                          <Mail className="h-3 w-3" />
                          {doctor.email ?? "No account email"}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-navy-700">
                        {doctor.specialization}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-navy-600">
                        {doctor.licenseNumber}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          tone={
                            doctor.accountStatus === "active" ? "green" : "rose"
                          }
                        >
                          {doctor.accountStatus}
                        </Badge>
                      </td>
                      <td className="py-3 text-xs text-navy-500">
                        {doctor.lastLoginAt
                          ? formatDateTime(doctor.lastLoginAt)
                          : "Never"}
                        <p className="text-[10px] text-navy-400">
                          Joined {formatDate(doctor.createdAt)}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-navy-500">
              <span>
                Page {doctors.data.pagination.page} of {totalPages} ·{" "}
                {doctors.data.pagination.total} doctors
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
              title="No doctors found"
              description="Try a different search term."
              action={<Stethoscope className="h-5 w-5 text-navy-400" />}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
