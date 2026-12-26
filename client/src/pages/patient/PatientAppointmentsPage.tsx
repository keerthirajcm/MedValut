import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CalendarPlus,
  Clock,
  Stethoscope,
  XCircle
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Spinner,
  Textarea
} from "../../components/ui";
import { patientPortalApi } from "../../services/api";
import {
  errorMessage,
  formatDate,
  formatTime,
  todayInputValue
} from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function PatientAppointmentsPage() {
  const queryClient = useQueryClient();
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(todayInputValue());
  const [startTime, setStartTime] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const doctors = useQuery({
    queryKey: ["patient-portal", "doctors"],
    queryFn: patientPortalApi.doctors
  });

  const slots = useQuery({
    queryKey: ["patient-portal", "slots", doctorId, date],
    queryFn: () => patientPortalApi.slots(doctorId, date),
    enabled: Boolean(doctorId && date)
  });

  const appointments = useQuery({
    queryKey: ["patient-portal", "appointments"],
    queryFn: patientPortalApi.appointments
  });

  const book = useMutation({
    mutationFn: patientPortalApi.bookAppointment,
    onSuccess: () => {
      setNotice("Your appointment has been booked.");
      setStartTime("");
      setReason("");
      void queryClient.invalidateQueries({
        queryKey: ["patient-portal", "appointments"]
      });
      void queryClient.invalidateQueries({
        queryKey: ["patient-portal", "slots", doctorId, date]
      });
    }
  });

  const cancel = useMutation({
    mutationFn: patientPortalApi.cancelAppointment,
    onSuccess: () => {
      setNotice("The appointment has been cancelled.");
      void queryClient.invalidateQueries({
        queryKey: ["patient-portal", "appointments"]
      });
    }
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    if (!doctorId || !date || !startTime) {
      return;
    }

    book.mutate({ doctorId, date, startTime, reason: reason.trim() || undefined });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="Appointments"
        description="Book a consultation with an available doctor and manage your upcoming visits."
      />

      <div className="grid gap-4 lg:grid-cols-[0.46fr_0.54fr]">
        <Card>
          <div className="flex items-center gap-2">
            <CalendarPlus className="h-4 w-4 text-cyan-700" />
            <h2 className="text-sm font-semibold text-navy-900">
              Book an appointment
            </h2>
          </div>

          <form className="mt-4 space-y-4" onSubmit={submit}>
            {notice ? <Alert tone="green">{notice}</Alert> : null}
            {book.isError ? <Alert>{errorMessage(book.error)}</Alert> : null}

            <Field label="Doctor" required>
              <Select
                required
                value={doctorId}
                onChange={(event) => {
                  setDoctorId(event.target.value);
                  setStartTime("");
                }}
              >
                <option value="">Choose a doctor</option>
                {(doctors.data?.doctors ?? []).map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.fullName} · {doctor.specialization}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Date" required>
              <input
                type="date"
                required
                min={todayInputValue()}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setStartTime("");
                }}
                className="w-full rounded-xl border border-navy-900/15 bg-white px-3.5 py-2.5 text-sm text-navy-950 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20"
              />
            </Field>

            <Field label="Available slots" required>
              {!doctorId ? (
                <p className="rounded-xl bg-navy-50 px-3 py-2 text-xs text-navy-500">
                  Choose a doctor to see their availability.
                </p>
              ) : slots.isLoading ? (
                <Spinner label="Checking availability…" />
              ) : slots.isError ? (
                <Alert>{errorMessage(slots.error)}</Alert>
              ) : slots.data && slots.data.slots.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {slots.data.slots.map((slot) => (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => setStartTime(slot.startTime)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                        startTime === slot.startTime
                          ? "border-cyan-600 bg-cyan-50 text-cyan-900"
                          : "border-navy-900/10 text-navy-700 hover:bg-navy-50"
                      }`}
                    >
                      {formatTime(slot.startTime)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-navy-50 px-3 py-2 text-xs text-navy-500">
                  No open slots on this date. Try another day.
                </p>
              )}
            </Field>

            <Field label="Reason" hint="Optional — briefly describe your concern.">
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={300}
              />
            </Field>

            <div className="flex justify-end">
              <Button
                type="submit"
                loading={book.isPending}
                disabled={!doctorId || !date || !startTime}
              >
                <CalendarPlus className="h-4 w-4" />
                Book appointment
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-cyan-700" />
            <h2 className="text-sm font-semibold text-navy-900">
              My appointments
            </h2>
          </div>

          {appointments.isError ? (
            <div className="mt-4">
              <Alert>{errorMessage(appointments.error)}</Alert>
            </div>
          ) : appointments.isLoading ? (
            <Spinner label="Loading appointments…" />
          ) : appointments.data && appointments.data.appointments.length > 0 ? (
            <div className="mt-4 space-y-2">
              {appointments.data.appointments.map((appointment) => {
                const doctor = resolveRef(appointment.doctorId);
                const isBooked = appointment.status === "booked";
                return (
                  <div
                    key={appointment.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                      <Stethoscope className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-navy-900">
                          {doctor?.fullName ?? "Doctor"}
                        </p>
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
                      </div>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-navy-400">
                        <Clock className="h-3 w-3" />
                        {formatDate(appointment.date)} ·{" "}
                        {formatTime(appointment.startTime)}
                        {doctor?.specialization
                          ? ` · ${doctor.specialization}`
                          : ""}
                      </p>
                      {appointment.reason ? (
                        <p className="mt-1 text-xs text-navy-600">
                          {appointment.reason}
                        </p>
                      ) : null}
                    </div>
                    {isBooked ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={cancel.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Cancel this appointment? The slot will be released."
                            )
                          ) {
                            cancel.mutate(appointment.id);
                          }
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState
                title="No appointments yet"
                description="Book your first consultation using the form."
              />
            </div>
          )}
          {cancel.isError ? (
            <div className="mt-3">
              <Alert>{errorMessage(cancel.error)}</Alert>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
