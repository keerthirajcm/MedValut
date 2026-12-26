import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CalendarPlus, Clock } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Spinner
} from "../../../components/ui";
import { doctorApi } from "../../../services/api";
import { errorMessage, formatDate, formatTime } from "../../../utils/format";
import { refId } from "../../../utils/refs";
import BookingDialog from "../BookingDialog";

export default function AppointmentsPanel({ patientId }: { patientId: string }) {
  const [open, setOpen] = useState(false);

  const appointments = useQuery({
    queryKey: ["appointments"],
    queryFn: doctorApi.appointments
  });

  const patientAppointments =
    appointments.data?.appointments.filter(
      (appointment) => refId(appointment.patientId) === patientId
    ) ?? [];

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-navy-900">Appointments</h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Booked against your weekly availability.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <CalendarPlus className="h-4 w-4" />
          Book visit
        </Button>
      </div>

      {appointments.isError ? (
        <div className="mt-4">
          <Alert>{errorMessage(appointments.error)}</Alert>
        </div>
      ) : appointments.isLoading ? (
        <Spinner label="Loading appointments…" />
      ) : patientAppointments.length > 0 ? (
        <div className="mt-4 space-y-2">
          {patientAppointments
            .slice()
            .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
            .map((appointment) => (
              <div
                key={appointment.id}
                className="flex items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
              >
                <span className="grid h-9 w-9 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                  <CalendarDays className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-navy-900">
                    {formatDate(appointment.date)}
                  </p>
                  <p className="flex items-center gap-1 text-xs text-navy-500">
                    <Clock className="h-3 w-3" />
                    {formatTime(appointment.startTime)} –{" "}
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
            ))}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState
            title="No appointments"
            description="Book this patient into an available slot."
            action={
              <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
                <CalendarPlus className="h-4 w-4" />
                Book an appointment
              </Button>
            }
          />
        </div>
      )}

      <BookingDialog
        open={open}
        onClose={() => setOpen(false)}
        patientId={patientId}
      />
    </Card>
  );
}
