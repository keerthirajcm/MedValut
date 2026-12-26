import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CalendarPlus, Clock, Users } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PatientAvatar,
  Spinner
} from "../../components/ui";
import { doctorApi } from "../../services/api";
import type { Appointment } from "../../types/api";
import {
  errorMessage,
  formatDate,
  formatTime,
  todayInputValue
} from "../../utils/format";
import { refId, resolveRef } from "../../utils/refs";
import BookingDialog from "./BookingDialog";

function AppointmentRow({ appointment }: { appointment: Appointment }) {
  const patient = resolveRef(appointment.patientId);
  const patientId = refId(appointment.patientId);

  return (
    <div className="flex items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3.5">
      {patient ? (
        <PatientAvatar name={patient.fullName} size="sm" />
      ) : (
        <span className="grid h-9 w-9 place-items-center rounded-full bg-navy-50 text-navy-500">
          <Users className="h-4 w-4" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        {patientId ? (
          <Link
            to={`/app/patients/${patientId}`}
            className="truncate text-sm font-semibold text-navy-900 hover:text-cyan-700"
          >
            {patient?.fullName ?? "Patient"}
          </Link>
        ) : (
          <p className="text-sm font-semibold text-navy-900">Patient</p>
        )}
        <p className="flex items-center gap-1 text-xs text-navy-500">
          <Clock className="h-3 w-3" />
          {formatDate(appointment.date)} · {formatTime(appointment.startTime)} –{" "}
          {formatTime(appointment.endTime)}
          {appointment.reason ? ` · ${appointment.reason}` : ""}
        </p>
      </div>
      <Badge
        tone={
          appointment.status === "booked"
            ? "cyan"
            : appointment.status === "completed"
              ? "green"
              : "slate"
        }
      >
        {appointment.status}
      </Badge>
    </div>
  );
}

export default function AppointmentsPage() {
  const [open, setOpen] = useState(false);

  const appointments = useQuery({
    queryKey: ["appointments"],
    queryFn: doctorApi.appointments
  });

  const today = todayInputValue();
  const all = appointments.data?.appointments ?? [];
  const upcoming = all
    .filter(
      (appointment) =>
        appointment.status === "booked" && appointment.date >= today
    )
    .sort((a, b) =>
      `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)
    );
  const past = all
    .filter(
      (appointment) =>
        appointment.status !== "booked" || appointment.date < today
    )
    .sort((a, b) =>
      `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`)
    );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Schedule"
        title="Appointments"
        description="Slots come from your weekly availability, with same-day time already excluded."
        actions={
          <Button onClick={() => setOpen(true)}>
            <CalendarPlus className="h-4 w-4" />
            Book appointment
          </Button>
        }
      />

      {appointments.isError ? (
        <Alert>{errorMessage(appointments.error)}</Alert>
      ) : appointments.isLoading ? (
        <Spinner label="Loading appointments…" />
      ) : all.length === 0 ? (
        <EmptyState
          title="No appointments yet"
          description="Set your weekly availability, then book the first patient."
          action={
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
              <CalendarPlus className="h-4 w-4" />
              Book an appointment
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy-900">
                Upcoming
              </h2>
              <Badge tone="cyan">{upcoming.length}</Badge>
            </div>
            <div className="mt-4 space-y-2">
              {upcoming.length > 0 ? (
                upcoming.map((appointment) => (
                  <AppointmentRow key={appointment.id} appointment={appointment} />
                ))
              ) : (
                <p className="rounded-xl border border-dashed border-navy-900/15 bg-navy-50/40 px-4 py-8 text-center text-sm text-navy-500">
                  Nothing booked ahead.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy-900">
                Past & closed
              </h2>
              <Badge tone="slate">{past.length}</Badge>
            </div>
            <div className="mt-4 space-y-2">
              {past.length > 0 ? (
                past.map((appointment) => (
                  <AppointmentRow key={appointment.id} appointment={appointment} />
                ))
              ) : (
                <p className="rounded-xl border border-dashed border-navy-900/15 bg-navy-50/40 px-4 py-8 text-center text-sm text-navy-500">
                  No past appointments.
                </p>
              )}
            </div>
          </Card>
        </div>
      )}

      <BookingDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
