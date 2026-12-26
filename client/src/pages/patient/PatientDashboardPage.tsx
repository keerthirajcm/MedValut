import { useMemo, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileText,
  QrCode,
  RefreshCw
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea
} from "../../components/ui";
import { useSession } from "../../hooks/useSession";
import { patientPortalApi, patientReportFileUrl } from "../../services/api";
import type { DoctorDirectoryEntry, TimeSlot } from "../../types/api";
import { ApiError } from "../../services/api";
import {
  errorMessage,
  formatDate,
  formatDateTime,
  formatTime,
  todayInputValue
} from "../../utils/format";
import { resolveRef } from "../../utils/refs";

type Tab = "appointments" | "reports";

export default function PatientDashboardPage() {
  const { session } = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("appointments");
  const [bookingOpen, setBookingOpen] = useState(false);
  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [selectedDate, setSelectedDate] = useState(todayInputValue());
  const [selectedSlot, setSelectedSlot] = useState("");
  const [reason, setReason] = useState("");
  const [bookingMessage, setBookingMessage] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const appointments = useQuery({
    queryKey: ["patient-portal", "appointments"],
    queryFn: patientPortalApi.appointments
  });
  const reports = useQuery({
    queryKey: ["patient-portal", "reports"],
    queryFn: patientPortalApi.reports
  });
  const doctors = useQuery({
    queryKey: ["patient-portal", "doctors"],
    queryFn: patientPortalApi.doctors,
    enabled: bookingOpen
  });
  const slots = useQuery({
    queryKey: ["patient-portal", "slots", selectedDoctor, selectedDate],
    queryFn: () => patientPortalApi.slots(selectedDoctor, selectedDate),
    enabled: bookingOpen && Boolean(selectedDoctor) && Boolean(selectedDate)
  });

  const doctorList = doctors.data?.doctors ?? [];

  const book = useMutation({
    mutationFn: () =>
      patientPortalApi.bookAppointment({
        doctorId: selectedDoctor,
        date: selectedDate,
        startTime: selectedSlot,
        reason: reason.trim() || undefined
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["patient-portal", "appointments"]
      });
      setBookingOpen(false);
      setSelectedSlot("");
      setReason("");
      setBookingError(null);
      setBookingMessage("Appointment booked successfully.");
    },
    onError: (error) => {
      setBookingError(errorMessage(error));
      setBookingMessage(null);
    }
  });

  const cancel = useMutation({
    mutationFn: patientPortalApi.cancelAppointment,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["patient-portal", "appointments"]
      });
    }
  });

  const upcoming = useMemo(
    () =>
      (appointments.data?.appointments ?? []).filter(
        (appointment) => appointment.status === "booked"
      ),
    [appointments.data?.appointments]
  );

  const patient = session?.patient;

  const openBooking = () => {
    setBookingError(null);
    setBookingMessage(null);
    setBookingOpen(true);
  };

  const handleDoctorChange = (event: ChangeEvent<HTMLSelectElement>) => {
    setSelectedDoctor(event.target.value);
    setSelectedSlot("");
  };

  const handleDateChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSelectedDate(event.target.value);
    setSelectedSlot("");
  };

  const activeDoctor: DoctorDirectoryEntry | undefined = doctorList.find(
    (doctor) => doctor.id === selectedDoctor
  );
  const availableSlots = (slots.data?.slots ?? []).filter(Boolean) as TimeSlot[];

  const loadError =
    (appointments.isError && appointments.error) ||
    (reports.isError && reports.error) ||
    null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title={patient ? `Welcome, ${patient.fullName.split(" ")[0]}` : "Welcome"}
        description="View your finalized records, reports, and appointments in one place."
        actions={
          <Button onClick={openBooking}>
            <CalendarClock className="h-4 w-4" />
            Book appointment
          </Button>
        }
      />

      {bookingMessage ? <Alert tone="green">{bookingMessage}</Alert> : null}
      {loadError ? <Alert>{errorMessage(loadError)}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">
            Upcoming
          </p>
          <p className="mt-2 text-3xl font-semibold text-navy-950">
            {appointments.isLoading ? "—" : upcoming.length}
          </p>
          <p className="mt-1 text-xs text-navy-500">Booked appointments</p>
        </Card>
        <Card>
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">
            Reports
          </p>
          <p className="mt-2 text-3xl font-semibold text-navy-950">
            {reports.isLoading ? "—" : reports.data?.reports.length ?? 0}
          </p>
          <p className="mt-1 text-xs text-navy-500">Files shared with you</p>
        </Card>
        <Card className="flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-400">
              Identity card
            </p>
            <p className="mt-2 text-sm text-navy-600">
              Show your QR card at reception for fast, secure access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/portal/card")}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-700 hover:text-cyan-800"
          >
            <QrCode className="h-4 w-4" />
            Open identity card
          </button>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "appointments", label: "Appointments" },
            { id: "reports", label: "Reports" }
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === item.id
                ? "bg-navy-950 text-white"
                : "border border-navy-900/10 bg-white text-navy-700 hover:bg-navy-50"
            }`}
          >
            {item.label}
          </button>
        ))}
        <div className="ml-auto">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void appointments.refetch();
              void reports.refetch();
            }}
            disabled={appointments.isFetching || reports.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${appointments.isFetching || reports.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {tab === "appointments" ? (
        <Card>
          <h2 className="text-sm font-semibold text-navy-900">Your appointments</h2>
          {appointments.isLoading ? (
            <Spinner label="Loading appointments..." />
          ) : appointments.isError ? (
            <div className="mt-4 space-y-3">
              <Alert>{errorMessage(appointments.error)}</Alert>
              <Button variant="secondary" size="sm" onClick={() => void appointments.refetch()}>
                Try again
              </Button>
            </div>
          ) : (appointments.data?.appointments.length ?? 0) === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No appointments yet"
                description="Book a visit with a doctor when you need care."
                action={
                  <Button size="sm" onClick={openBooking}>
                    Book an appointment
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {appointments.data?.appointments.map((appointment) => {
                const doctor = resolveRef(appointment.doctorId);
                return (
                  <div
                    key={appointment.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
                  >
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-navy-50 text-navy-700">
                      <Clock3 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-navy-900">
                        {doctor?.fullName ?? "Doctor"}
                      </p>
                      <p className="text-xs text-navy-500">
                        {formatDate(appointment.date)} • {formatTime(appointment.startTime)}–{formatTime(appointment.endTime)}
                        {appointment.reason ? ` • ${appointment.reason}` : ""}
                      </p>
                    </div>
                    <Badge tone={appointment.status === "booked" ? "green" : appointment.status === "cancelled" ? "rose" : "slate"}>
                      {appointment.status === "booked" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : appointment.status === "cancelled" ? (
                        <AlertCircle className="h-3 w-3" />
                      ) : null}
                      {appointment.status}
                    </Badge>
                    {appointment.status === "booked" ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={cancel.isPending && cancel.variables === appointment.id}
                        onClick={() => cancel.mutate(appointment.id)}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-navy-900">Your reports</h2>
            <button
              type="button"
              onClick={() => navigate("/portal/reports")}
              className="text-xs font-semibold text-cyan-700 hover:text-cyan-800"
            >
              Open reports
            </button>
          </div>
          {reports.isLoading ? (
            <Spinner label="Loading reports..." />
          ) : reports.isError ? (
            <div className="mt-4 space-y-3">
              <Alert>{errorMessage(reports.error)}</Alert>
              <Button variant="secondary" size="sm" onClick={() => void reports.refetch()}>
                Try again
              </Button>
            </div>
          ) : (reports.data?.reports.length ?? 0) === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No medical reports available yet."
                description="Reports uploaded by your care team will appear here."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-2">
              {reports.data?.reports.map((report) => {
                const doctor = resolveRef(report.doctorId);
                return (
                  <div
                    key={report.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {report.description}
                      </p>
                      <p className="text-xs text-navy-500">
                        {report.category} • {doctor?.fullName ?? "Care team"} • {formatDateTime(report.uploadedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={patientReportFileUrl(report.id, false)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </a>
                      <a
                        href={patientReportFileUrl(report.id, true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={bookingOpen}
        onClose={() => setBookingOpen(false)}
        title="Book an appointment"
        description="Choose a doctor, a date, and an available slot."
        footer={
          <>
            <Button variant="secondary" onClick={() => setBookingOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => book.mutate()}
              loading={book.isPending}
              disabled={!selectedDoctor || !selectedDate || !selectedSlot}
            >
              Confirm booking
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {bookingError ? <Alert>{bookingError}</Alert> : null}
          <Field label="Doctor" required>
            <Select value={selectedDoctor} onChange={handleDoctorChange}>
              <option value="">Select a doctor</option>
              {doctorList.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.fullName} — {doctor.specialization}
                </option>
              ))}
            </Select>
          </Field>
          {activeDoctor?.bio ? (
            <p className="rounded-xl bg-navy-50/70 px-3.5 py-3 text-xs text-navy-600">
              {activeDoctor.bio}
            </p>
          ) : null}
          <Field label="Date" required>
            <Input
              type="date"
              min={todayInputValue()}
              value={selectedDate}
              onChange={handleDateChange}
            />
          </Field>
          <Field label="Available slot" required>
            {selectedDoctor ? (
              slots.isLoading ? (
                <p className="text-sm text-navy-500">Loading available slots…</p>
              ) : slots.isError ? (
                <Alert>
                  {slots.error instanceof ApiError
                    ? slots.error.message
                    : "Could not load slots."}
                </Alert>
              ) : availableSlots.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {availableSlots.map((slot) => (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => setSelectedSlot(slot.startTime)}
                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                        selectedSlot === slot.startTime
                          ? "border-navy-950 bg-navy-950 text-white"
                          : "border-navy-900/10 bg-white text-navy-700 hover:border-cyan-500/40 hover:bg-cyan-50"
                      }`}
                    >
                      {formatTime(slot.startTime)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-navy-900/15 px-3.5 py-3 text-sm text-navy-500">
                  No open slots for this date. Try another day.
                </p>
              )
            ) : (
              <p className="text-sm text-navy-500">Select a doctor first.</p>
            )}
          </Field>
          <Field label="Reason" hint="Optional">
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="What do you need help with?"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}


