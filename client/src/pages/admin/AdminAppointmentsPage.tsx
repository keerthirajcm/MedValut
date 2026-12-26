import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Clock, Search } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  PatientAvatar,
  Select,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import { errorMessage, formatDate, formatTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function AdminAppointmentsPage() {
  const [status, setStatus] = useState<
    "all" | "booked" | "cancelled" | "completed"
  >("all");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [date, setDate] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);

  const filters = {
    page,
    limit: 25,
    status,
    search: deferredSearch.trim() || undefined,
    date: date || undefined,
    month: month || undefined,
    year: year || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    sort
  };

  const appointments = useQuery({
    queryKey: ["admin", "appointments", filters],
    queryFn: () => adminApi.appointments(filters)
  });

  const totalPages = appointments.data
    ? Math.max(
        1,
        Math.ceil(
          appointments.data.pagination.total /
            appointments.data.pagination.limit
        )
      )
    : 1;

  const resetPage = () => setPage(1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Appointments"
        description="Search bookings by patient or doctor, filter by appointment date, and sort results across all doctors."
      />

      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <label className="relative min-w-[240px] flex-1">
            <span className="sr-only">Search by patient or doctor</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                resetPage();
              }}
              placeholder="Search patient name, patient ID, or doctor…"
              className="pl-9"
            />
          </label>
          <Select
            className="max-w-[160px]"
            value={status}
            onChange={(event) => {
              setStatus(
                event.target.value as
                  | "all"
                  | "booked"
                  | "cancelled"
                  | "completed"
              );
              resetPage();
            }}
          >
            <option value="all">All statuses</option>
            <option value="booked">Booked</option>
            <option value="cancelled">Cancelled</option>
            <option value="completed">Completed</option>
          </Select>
          <Select
            className="max-w-[140px]"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as "newest" | "oldest");
              resetPage();
            }}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </Select>
          <span className="ml-auto text-xs text-navy-500">
            {appointments.data?.pagination.total ?? 0} appointments
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs font-medium text-navy-600">
            <span className="mb-1 block">Appointment date</span>
            <Input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                resetPage();
              }}
            />
          </label>
          <label className="text-xs font-medium text-navy-600">
            <span className="mb-1 block">Month</span>
            <Input
              type="month"
              value={month}
              onChange={(event) => {
                setMonth(event.target.value);
                resetPage();
              }}
            />
          </label>
          <label className="text-xs font-medium text-navy-600">
            <span className="mb-1 block">Year</span>
            <Input
              type="number"
              min="2000"
              max="2100"
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
                resetPage();
              }}
              placeholder="YYYY"
              className="w-24"
            />
          </label>
          <label className="text-xs font-medium text-navy-600">
            <span className="mb-1 block">From</span>
            <Input
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                resetPage();
              }}
            />
          </label>
          <label className="text-xs font-medium text-navy-600">
            <span className="mb-1 block">To</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                resetPage();
              }}
            />
          </label>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setStatus("all");
              setDate("");
              setMonth("");
              setYear("");
              setDateFrom("");
              setDateTo("");
              setSort("newest");
              resetPage();
            }}
          >
            Reset
          </Button>
        </div>

        {appointments.isError ? (
          <div className="mt-4">
            <Alert>{errorMessage(appointments.error)}</Alert>
          </div>
        ) : appointments.isLoading ? (
          <Spinner label="Loading appointments…" />
        ) : appointments.data && appointments.data.appointments.length > 0 ? (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-navy-900/10 text-[10px] uppercase tracking-wide text-navy-400">
                    <th className="pb-2 pr-4 font-semibold">Patient</th>
                    <th className="pb-2 pr-4 font-semibold">Patient ID</th>
                    <th className="pb-2 pr-4 font-semibold">Doctor</th>
                    <th className="pb-2 pr-4 font-semibold">Appointment</th>
                    <th className="pb-2 pr-4 font-semibold">Booked</th>
                    <th className="pb-2 pr-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.data.appointments.map((appointment) => {
                    const patient = resolveRef(appointment.patientId);
                    const doctor = resolveRef(appointment.doctorId);
                    return (
                      <tr
                        key={appointment.id}
                        className="border-b border-navy-900/5 last:border-0"
                      >
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            {patient ? (
                              <PatientAvatar
                                name={patient.fullName}
                                size="sm"
                              />
                            ) : (
                              <span className="grid h-9 w-9 place-items-center rounded-full bg-navy-50 text-navy-500">
                                <CalendarDays className="h-4 w-4" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-navy-900">
                                {patient?.fullName ?? "Patient"}
                              </p>
                              {appointment.reason ? (
                                <p className="mt-0.5 line-clamp-1 text-[11px] text-navy-500">
                                  {appointment.reason}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-navy-600">
                          {patient?.patientCode ?? "—"}
                        </td>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-navy-900">
                            {doctor?.fullName ?? "Doctor"}
                          </p>
                          <p className="text-[11px] text-navy-400">
                            {doctor?.specialization ?? "—"}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-xs text-navy-600">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <CalendarDays className="h-3.5 w-3.5" />
                            {formatDate(appointment.date)}
                          </span>
                          <p className="mt-0.5 inline-flex items-center gap-1 text-navy-400">
                            <Clock className="h-3.5 w-3.5" />
                            {formatTime(appointment.startTime)} –{" "}
                            {formatTime(appointment.endTime)}
                          </p>
                        </td>
                        <td className="py-3 pr-4 text-xs text-navy-500">
                          {formatDate(appointment.createdAt)}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            tone={
                              appointment.status === "booked"
                                ? "green"
                                : appointment.status === "completed"
                                  ? "cyan"
                                  : "rose"
                            }
                          >
                            {appointment.status}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-navy-500">
              <span>
                Page {appointments.data.pagination.page} of {totalPages}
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
              title="No appointments match these filters"
              description="Try a different patient, doctor, status, or date range."
            />
          </div>
        )}
      </Card>
    </div>
  );
}
