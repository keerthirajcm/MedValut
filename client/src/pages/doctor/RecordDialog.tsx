import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileLock2,
  FileText,
  Hash,
  Lock,
  PenLine,
  Plus,
  ScrollText
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  Modal,
  Spinner,
  Textarea
} from "../../components/ui";
import { RecordStatusBadge } from "../../components/records";
import { patientApi, recordApi } from "../../services/api";
import type { MedicalRecord } from "../../types/api";
import {
  errorMessage,
  formatDate,
  formatDateTime,
  toDateTimeInputValue
} from "../../utils/format";
import { resolveRef } from "../../utils/refs";

function numberOrUndefined(value: string): number | undefined {
  if (!value.trim()) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function humanizeAction(action: string): string {
  return action
    .split(".")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" · ");
}

export default function RecordDialog({
  open,
  onClose,
  patientId,
  record,
  onChanged
}: {
  open: boolean;
  onClose: () => void;
  patientId: string;
  record: MedicalRecord | null;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [encounterDate, setEncounterDate] = useState(toDateTimeInputValue());
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [notes, setNotes] = useState("");
  const [bloodPressure, setBloodPressure] = useState("");
  const [heartRate, setHeartRate] = useState("");
  const [temperature, setTemperature] = useState("");
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [oxygen, setOxygen] = useState("");
  const [addendumReason, setAddendumReason] = useState("");
  const [addendumContent, setAddendumContent] = useState("");
  const [error, setError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["record", record?.id],
    queryFn: () => recordApi.get(record?.id as string),
    enabled: open && Boolean(record)
  });

  const audit = useQuery({
    queryKey: ["record", record?.id, "audit"],
    queryFn: () => recordApi.audit(record?.id as string),
    enabled: open && Boolean(record) && record?.status === "finalized"
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    const current = detail.data?.record ?? record;

    if (current) {
      const date = new Date(current.encounterDate);
      setEncounterDate(toDateTimeInputValue(date));
      setChiefComplaint(current.chiefComplaint ?? "");
      setDiagnosis(current.diagnosis);
      setNotes(current.notes ?? "");
      setBloodPressure(current.vitals?.bloodPressure ?? "");
      setHeartRate(current.vitals?.heartRate?.toString() ?? "");
      setTemperature(current.vitals?.temperatureC?.toString() ?? "");
      setWeight(current.vitals?.weightKg?.toString() ?? "");
      setHeight(current.vitals?.heightCm?.toString() ?? "");
      setOxygen(current.vitals?.oxygenSaturation?.toString() ?? "");
    } else {
      setEncounterDate(toDateTimeInputValue());
      setChiefComplaint("");
      setDiagnosis("");
      setNotes("");
      setBloodPressure("");
      setHeartRate("");
      setTemperature("");
      setWeight("");
      setHeight("");
      setOxygen("");
    }

    setAddendumReason("");
    setAddendumContent("");
    setError(null);
  }, [open, record, detail.data]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["patient", patientId] });
    void queryClient.invalidateQueries({ queryKey: ["record", record?.id] });
    void queryClient.invalidateQueries({ queryKey: ["doctor", "overview"] });
    onChanged();
  };

  const buildInput = () => ({
    encounterDate: new Date(encounterDate).toISOString(),
    chiefComplaint: chiefComplaint.trim() || undefined,
    diagnosis: diagnosis.trim(),
    notes: notes.trim() || undefined,
    vitals: {
      bloodPressure: bloodPressure.trim() || undefined,
      heartRate: numberOrUndefined(heartRate),
      temperatureC: numberOrUndefined(temperature),
      weightKg: numberOrUndefined(weight),
      heightCm: numberOrUndefined(height),
      oxygenSaturation: numberOrUndefined(oxygen)
    }
  });

  const createRecord = useMutation({
    mutationFn: () => patientApi.createRecord(patientId, buildInput()),
    onSuccess: () => {
      invalidate();
      onClose();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const updateRecord = useMutation({
    mutationFn: () => recordApi.update(record?.id as string, buildInput()),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["record", record?.id] });
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const finalizeRecord = useMutation({
    mutationFn: () => recordApi.finalize(record?.id as string),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["record", record?.id] });
      onClose();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const addAddendum = useMutation({
    mutationFn: () =>
      recordApi.addAddendum(record?.id as string, {
        reason: addendumReason.trim(),
        content: addendumContent.trim()
      }),
    onSuccess: () => {
      setAddendumReason("");
      setAddendumContent("");
      invalidate();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const current = detail.data?.record ?? record;
  const finalized = current?.status === "finalized";

  const form = (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Encounter date & time" required>
          <Input
            type="datetime-local"
            value={encounterDate}
            onChange={(event) => setEncounterDate(event.target.value)}
          />
        </Field>
        <Field label="Diagnosis" required>
          <Input
            value={diagnosis}
            onChange={(event) => setDiagnosis(event.target.value)}
            placeholder="Primary working diagnosis"
          />
        </Field>
      </div>

      <Field label="Chief complaint">
        <Textarea
          value={chiefComplaint}
          onChange={(event) => setChiefComplaint(event.target.value)}
          placeholder="What brought the patient in?"
          className="min-h-20"
        />
      </Field>

      <Field label="Clinical notes">
        <Textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="History, examination findings, plan…"
          className="min-h-28"
        />
      </Field>

      <div>
        <p className="mb-2 text-sm font-medium text-navy-800">Vitals</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Blood pressure">
            <Input
              value={bloodPressure}
              onChange={(event) => setBloodPressure(event.target.value)}
              placeholder="120/80"
            />
          </Field>
          <Field label="Heart rate (bpm)">
            <Input
              type="number"
              min="0"
              value={heartRate}
              onChange={(event) => setHeartRate(event.target.value)}
              placeholder="72"
            />
          </Field>
          <Field label="Temperature (°C)">
            <Input
              type="number"
              step="0.1"
              min="0"
              value={temperature}
              onChange={(event) => setTemperature(event.target.value)}
              placeholder="36.8"
            />
          </Field>
          <Field label="Weight (kg)">
            <Input
              type="number"
              step="0.1"
              min="0"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              placeholder="64"
            />
          </Field>
          <Field label="Height (cm)">
            <Input
              type="number"
              step="0.1"
              min="0"
              value={height}
              onChange={(event) => setHeight(event.target.value)}
              placeholder="168"
            />
          </Field>
          <Field label="O₂ saturation (%)">
            <Input
              type="number"
              min="0"
              max="100"
              value={oxygen}
              onChange={(event) => setOxygen(event.target.value)}
              placeholder="98"
            />
          </Field>
        </div>
      </div>

      {error ? <Alert>{error}</Alert> : null}
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={record ? "Medical record" : "New medical record"}
      description={
        record
          ? finalized
            ? "This record is sealed. It can only be extended with an addendum."
            : "Drafts stay editable until you finalize them."
          : "Document the encounter. You can save a draft and finalize later."
      }
      footer={
        finalized ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : record ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => updateRecord.mutate()}
              loading={updateRecord.isPending}
            >
              Save draft
            </Button>
            <Button
              onClick={() => {
                if (
                  window.confirm(
                    "Finalize this record? It becomes immutable and is sealed with a hash."
                  )
                ) {
                  finalizeRecord.mutate();
                }
              }}
              loading={finalizeRecord.isPending}
            >
              <Lock className="h-4 w-4" />
              Finalize record
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => createRecord.mutate()}
              loading={createRecord.isPending}
            >
              <Plus className="h-4 w-4" />
              Create draft
            </Button>
          </>
        )
      }
    >
      {record && detail.isLoading ? (
        <Spinner label="Loading record…" />
      ) : finalized && current ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <RecordStatusBadge status="finalized" />
              <span className="text-xs font-medium text-emerald-800">
                Sealed {formatDateTime(current.finalizedAt)}
              </span>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                  Encounter
                </dt>
                <dd className="font-medium text-navy-900">
                  {formatDateTime(current.encounterDate)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                  Diagnosis
                </dt>
                <dd className="font-medium text-navy-900">{current.diagnosis}</dd>
              </div>
              {current.chiefComplaint ? (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                    Chief complaint
                  </dt>
                  <dd className="text-navy-800">{current.chiefComplaint}</dd>
                </div>
              ) : null}
              {current.notes ? (
                <div className="sm:col-span-2">
                  <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                    Clinical notes
                  </dt>
                  <dd className="whitespace-pre-wrap text-navy-800">
                    {current.notes}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          {current.vitals ? (
            <div>
              <p className="mb-2 text-sm font-semibold text-navy-900">Vitals</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  ["Blood pressure", current.vitals.bloodPressure],
                  ["Heart rate", current.vitals.heartRate],
                  ["Temperature", current.vitals.temperatureC],
                  ["Weight", current.vitals.weightKg],
                  ["Height", current.vitals.heightCm],
                  ["O₂ saturation", current.vitals.oxygenSaturation]
                ]
                  .filter(([, value]) => value !== undefined && value !== "")
                  .map(([label, value]) => (
                    <div
                      key={String(label)}
                      className="rounded-xl bg-navy-50 px-3 py-2"
                    >
                      <p className="text-[10px] uppercase tracking-wide text-navy-400">
                        {label}
                      </p>
                      <p className="text-sm font-semibold text-navy-800">
                        {value}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border border-navy-900/10 bg-navy-50/50 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-navy-700">
              <Hash className="h-3.5 w-3.5 text-cyan-600" />
              Integrity
            </p>
            <p className="mt-2 break-all font-mono text-[11px] text-navy-600">
              {current.recordHash}
            </p>
            {current.prevHash ? (
              <p className="mt-1 break-all font-mono text-[10px] text-navy-400">
                prev: {current.prevHash}
              </p>
            ) : null}
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <ScrollText className="h-4 w-4 text-navy-400" />
              Addenda
            </p>
            {detail.data?.addenda.length ? (
              <div className="space-y-2">
                {detail.data.addenda.map((addendum) => (
                  <div
                    key={addendum.id}
                    className="rounded-xl border border-navy-900/10 bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone="amber">{addendum.reason}</Badge>
                      <span className="text-[11px] text-navy-400">
                        {formatDateTime(addendum.createdAt)}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-navy-700">
                      {addendum.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-navy-900/15 bg-navy-50/40 px-4 py-4 text-sm text-navy-500">
                No addenda yet.
              </p>
            )}

            <div className="mt-3 space-y-3 rounded-xl border border-navy-900/10 p-4">
              <Field label="Addendum reason" required>
                <Input
                  value={addendumReason}
                  onChange={(event) => setAddendumReason(event.target.value)}
                  placeholder="e.g. Lab result follow-up"
                />
              </Field>
              <Field label="Addendum content" required>
                <Textarea
                  value={addendumContent}
                  onChange={(event) => setAddendumContent(event.target.value)}
                  placeholder="Append clarifying information without altering the original record."
                />
              </Field>
              {error ? <Alert>{error}</Alert> : null}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => addAddendum.mutate()}
                loading={addAddendum.isPending}
                disabled={!addendumReason.trim() || !addendumContent.trim()}
              >
                <Plus className="h-4 w-4" />
                Append addendum
              </Button>
            </div>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <FileLock2 className="h-4 w-4 text-navy-400" />
              Audit trail
            </p>
            {audit.isLoading ? (
              <Spinner label="Loading audit trail…" />
            ) : audit.data?.entries.length ? (
              <ol className="space-y-2">
                {audit.data.entries.map((entry) => {
                  const actor = resolveRef(entry.actorId);
                  return (
                    <li
                      key={entry.id}
                      className="flex items-start gap-3 rounded-xl border border-navy-900/8 px-3.5 py-2.5"
                    >
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-navy-800">
                          {humanizeAction(entry.action)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-navy-500">
                          {actor?.name ?? entry.actorRole ?? "System"} ·{" "}
                          {formatDate(entry.createdAt)}{" "}
                          {new Date(entry.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-sm text-navy-500">No audit entries.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {record ? (
              <Badge tone="amber">
                <PenLine className="h-3 w-3" />
                Draft
              </Badge>
            ) : (
              <Badge tone="navy">
                <FileText className="h-3 w-3" />
                New encounter
              </Badge>
            )}
            {record ? (
              <span className="text-xs text-navy-400">
                Created {formatDate(record.createdAt)}
              </span>
            ) : null}
          </div>
          {form}
        </div>
      )}
    </Modal>
  );
}
