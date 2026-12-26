import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock } from "lucide-react";
import {
  Alert,
  Button,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea
} from "../../components/ui";
import { doctorApi, patientApi } from "../../services/api";
import {
  errorMessage,
  formatTime,
  todayInputValue
} from "../../utils/format";

export default function BookingDialog({
  open,
  onClose,
  patientId,
  onBooked
}: {
  open: boolean;
  onClose: () => void;
  patientId?: string;
  onBooked?: () => void;
}) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayInputValue());
  const [selectedPatient, setSelectedPatient] = useState(patientId ?? "");
  const [slot, setSlot] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDate(todayInputValue());
      setSelectedPatient(patientId ?? "");
      setSlot("");
      setReason("");
      setError(null);
    }
  }, [open, patientId]);

  const patients = useQuery({
    queryKey: ["patients", ""],
    queryFn: () => patientApi.list(),
    enabled: open && !patientId
  });

  const slots = useQuery({
    queryKey: ["slots", date],
    queryFn: () => doctorApi.slots(date),
    enabled: open && Boolean(date)
  });

  const book = useMutation({
    mutationFn: doctorApi.bookAppointment,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["appointments"] });
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
      void queryClient.invalidateQueries({ queryKey: ["doctor", "overview"] });
      onBooked?.();
      onClose();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const submit = () => {
    setError(null);

    if (!selectedPatient) {
      setError("Choose a patient first.");
      return;
    }

    if (!slot) {
      setError("Choose an available time slot.");
      return;
    }

    book.mutate({
      patientId: selectedPatient,
      date,
      startTime: slot,
      reason: reason.trim() || undefined
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Book an appointment"
      description="Slots are generated from your weekly availability and exceptions."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={book.isPending}>
            Confirm booking
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Alert>{error}</Alert> : null}

        {!patientId ? (
          <Field label="Patient" required>
            <Select
              value={selectedPatient}
              onChange={(event) => setSelectedPatient(event.target.value)}
            >
              <option value="">Select a patient…</option>
              {patients.data?.patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.fullName} · {patient.patientCode}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Date" required>
          <Input
            type="date"
            min={todayInputValue()}
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setSlot("");
            }}
          />
        </Field>

        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-navy-800">
            <Clock className="h-4 w-4 text-navy-400" />
            Available slots
          </p>
          {slots.isLoading ? (
            <Spinner label="Generating slots…" />
          ) : slots.isError ? (
            <Alert>{errorMessage(slots.error)}</Alert>
          ) : slots.data && slots.data.slots.length > 0 ? (
            <div className="grid max-h-52 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
              {slots.data.slots.map((item) => (
                <button
                  key={item.startTime}
                  type="button"
                  onClick={() => setSlot(item.startTime)}
                  className={
                    slot === item.startTime
                      ? "rounded-xl bg-navy-950 px-2 py-2 text-xs font-semibold text-white"
                      : "rounded-xl border border-navy-900/10 bg-white px-2 py-2 text-xs font-medium text-navy-700 transition hover:border-cyan-500/40 hover:bg-cyan-50/40"
                  }
                >
                  {formatTime(item.startTime)}
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-navy-900/15 bg-navy-50/50 px-4 py-6 text-center text-sm text-navy-500">
              <CalendarDays className="mx-auto mb-2 h-5 w-5 text-navy-300" />
              No slots for this date. Adjust your availability or choose another
              day.
            </div>
          )}
        </div>

        <Field label="Reason for visit" hint="Optional">
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Follow-up, new complaint, review of reports…"
            className="min-h-20"
          />
        </Field>
      </div>
    </Modal>
  );
}
