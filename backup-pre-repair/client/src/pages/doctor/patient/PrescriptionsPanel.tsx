import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp, Pill, Plus, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea
} from "../../../components/ui";
import { patientApi, downloadUrl } from "../../../services/api";
import type { Medicine } from "../../../types/api";
import { errorMessage, formatDate } from "../../../utils/format";
import { resolveRef } from "../../../utils/refs";

const emptyMedicine: Medicine = {
  name: "",
  dosage: "",
  frequency: "",
  duration: "",
  instructions: ""
};

export default function PrescriptionsPanel({ patientId }: { patientId: string }) {
  const queryClient = useQueryClient();
  const [manualOpen, setManualOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [medicines, setMedicines] = useState<Medicine[]>([{ ...emptyMedicine }]);
  const [notes, setNotes] = useState("");
  const [recordId, setRecordId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const prescriptions = useQuery({
    queryKey: ["patient", patientId, "prescriptions"],
    queryFn: () => patientApi.prescriptions(patientId)
  });

  const records = useQuery({
    queryKey: ["patient", patientId, "records"],
    queryFn: () => patientApi.records(patientId)
  });

  const reset = () => {
    setMedicines([{ ...emptyMedicine }]);
    setNotes("");
    setRecordId("");
    setFile(null);
    setError(null);
  };

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["patient", patientId, "prescriptions"]
    });
  };

  const create = useMutation({
    mutationFn: () =>
      patientApi.createPrescription(patientId, {
        medicines: medicines.filter(
          (medicine) =>
            medicine.name.trim() &&
            medicine.dosage.trim() &&
            medicine.frequency.trim() &&
            medicine.duration.trim()
        ),
        notes: notes.trim() || undefined,
        recordId: recordId || undefined
      }),
    onSuccess: () => {
      invalidate();
      setManualOpen(false);
      reset();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const upload = useMutation({
    mutationFn: () => {
      if (!file) {
        throw new Error("Choose a prescription file first.");
      }

      return patientApi.uploadPrescription(patientId, {
        file,
        notes: notes.trim() || undefined,
        recordId: recordId || undefined
      });
    },
    onSuccess: () => {
      invalidate();
      setUploadOpen(false);
      reset();
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const updateMedicine = (
    index: number,
    key: keyof Medicine,
    value: string
  ) => {
    setMedicines((current) =>
      current.map((medicine, itemIndex) =>
        itemIndex === index ? { ...medicine, [key]: value } : medicine
      )
    );
  };

  const validMedicines = medicines.filter(
    (medicine) =>
      medicine.name.trim() &&
      medicine.dosage.trim() &&
      medicine.frequency.trim() &&
      medicine.duration.trim()
  );

  const recordOptions = (
    <>
      <option value="">No linked record</option>
      {records.data?.records.map((record) => (
        <option key={record.id} value={record.id}>
          {record.diagnosis} ·{" "}
          {new Date(record.encounterDate).toLocaleDateString()}
        </option>
      ))}
    </>
  );

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-navy-900">Prescriptions</h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Structured medication plans or scanned prescriptions.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setUploadOpen(true)}>
            <FileUp className="h-4 w-4" />
            Upload
          </Button>
          <Button size="sm" onClick={() => setManualOpen(true)}>
            <Plus className="h-4 w-4" />
            New prescription
          </Button>
        </div>
      </div>

      {prescriptions.isError ? (
        <div className="mt-4">
          <Alert>{errorMessage(prescriptions.error)}</Alert>
        </div>
      ) : prescriptions.isLoading ? (
        <Spinner label="Loading prescriptions…" />
      ) : prescriptions.data && prescriptions.data.prescriptions.length > 0 ? (
        <div className="mt-4 space-y-3">
          {prescriptions.data.prescriptions.map((prescription) => {
            const doctor = resolveRef(prescription.doctorId);
            return (
              <div
                key={prescription.id}
                className="rounded-xl border border-navy-900/8 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                      <Pill className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-navy-900">
                        {prescription.type === "manual"
                          ? `${prescription.medicines.length} medication${
                              prescription.medicines.length === 1 ? "" : "s"
                            }`
                          : "Scanned prescription"}
                      </p>
                      <p className="text-xs text-navy-500">
                        {formatDate(prescription.issuedAt)}
                        {doctor ? ` · ${doctor.fullName}` : ""}
                      </p>
                    </div>
                  </div>
                  {prescription.type === "upload" && prescription.fileId ? (
                    <a href={downloadUrl(`/prescriptions/${prescription.id}/file`)}>
                      <Button variant="secondary" size="sm">
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </Button>
                    </a>
                  ) : (
                    <Badge tone="navy">Manual</Badge>
                  )}
                </div>

                {prescription.medicines.length > 0 ? (
                  <div className="mt-3 overflow-hidden rounded-lg border border-navy-900/8">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-navy-50 text-[10px] uppercase tracking-wide text-navy-500">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Medicine</th>
                          <th className="px-3 py-2 font-semibold">Dosage</th>
                          <th className="px-3 py-2 font-semibold">Frequency</th>
                          <th className="px-3 py-2 font-semibold">Duration</th>
                        </tr>
                      </thead>
                      <tbody>
                        {prescription.medicines.map((medicine, index) => (
                          <tr
                            key={`${medicine.name}-${index}`}
                            className="border-t border-navy-900/5"
                          >
                            <td className="px-3 py-2 font-medium text-navy-800">
                              {medicine.name}
                              {medicine.instructions ? (
                                <span className="block text-[10px] font-normal text-navy-400">
                                  {medicine.instructions}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 text-navy-600">
                              {medicine.dosage}
                            </td>
                            <td className="px-3 py-2 text-navy-600">
                              {medicine.frequency}
                            </td>
                            <td className="px-3 py-2 text-navy-600">
                              {medicine.duration}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {prescription.notes ? (
                  <p className="mt-2 text-xs text-navy-500">{prescription.notes}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState
            title="No prescriptions yet"
            description="Create a structured prescription or upload a scanned copy."
            action={
              <Button size="sm" variant="secondary" onClick={() => setManualOpen(true)}>
                <Plus className="h-4 w-4" />
                Create prescription
              </Button>
            }
          />
        </div>
      )}

      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        width="lg"
        title="New prescription"
        description="Add each medication with dosage, frequency, and duration."
        footer={
          <>
            <Button variant="secondary" onClick={() => setManualOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => create.mutate()}
              loading={create.isPending}
              disabled={validMedicines.length === 0}
            >
              Issue prescription
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}

          <div className="space-y-3">
            {medicines.map((medicine, index) => (
              <div
                key={index}
                className="rounded-xl border border-navy-900/10 bg-navy-50/30 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">
                    Medication {index + 1}
                  </p>
                  {medicines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setMedicines((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index)
                        )
                      }
                      className="text-navy-400 transition hover:text-rose-600"
                      aria-label="Remove medication"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Input
                    value={medicine.name}
                    onChange={(event) =>
                      updateMedicine(index, "name", event.target.value)
                    }
                    placeholder="Medicine name"
                  />
                  <Input
                    value={medicine.dosage}
                    onChange={(event) =>
                      updateMedicine(index, "dosage", event.target.value)
                    }
                    placeholder="Dosage (e.g. 500 mg)"
                  />
                  <Input
                    value={medicine.frequency}
                    onChange={(event) =>
                      updateMedicine(index, "frequency", event.target.value)
                    }
                    placeholder="Frequency (e.g. twice daily)"
                  />
                  <Input
                    value={medicine.duration}
                    onChange={(event) =>
                      updateMedicine(index, "duration", event.target.value)
                    }
                    placeholder="Duration (e.g. 5 days)"
                  />
                  <Input
                    value={medicine.instructions ?? ""}
                    onChange={(event) =>
                      updateMedicine(index, "instructions", event.target.value)
                    }
                    placeholder="Instructions (optional)"
                    className="sm:col-span-2"
                  />
                </div>
              </div>
            ))}
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setMedicines((current) => [...current, { ...emptyMedicine }])
            }
          >
            <Plus className="h-4 w-4" />
            Add another medication
          </Button>

          <Field label="Link to a record" hint="Optional">
            <Select value={recordId} onChange={(event) => setRecordId(event.target.value)}>
              {recordOptions}
            </Select>
          </Field>

          <Field label="Notes">
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Advice, follow-up, warnings…"
              className="min-h-20"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload a prescription"
        description="PDF, JPEG, or PNG up to 10 MB."
        footer={
          <>
            <Button variant="secondary" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => upload.mutate()}
              loading={upload.isPending}
              disabled={!file}
            >
              Upload
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          <Field label="File" required>
            <Input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Field>
          <Field label="Link to a record" hint="Optional">
            <Select value={recordId} onChange={(event) => setRecordId(event.target.value)}>
              {recordOptions}
            </Select>
          </Field>
          <Field label="Notes">
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className="min-h-20"
            />
          </Field>
        </div>
      </Modal>
    </Card>
  );
}
