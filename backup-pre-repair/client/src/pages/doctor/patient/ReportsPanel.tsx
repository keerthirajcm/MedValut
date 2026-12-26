import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp, FolderOpen, Plus } from "lucide-react";
import {
  Alert,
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
import type { ReportCategory } from "../../../types/api";
import { errorMessage, formatDateTime } from "../../../utils/format";
import { resolveRef } from "../../../utils/refs";

const CATEGORIES: ReportCategory[] = [
  "X-ray",
  "MRI",
  "CT Scan",
  "Ultrasound",
  "ECG",
  "Blood Test",
  "Other"
];

export default function ReportsPanel({ patientId }: { patientId: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory>("Blood Test");
  const [description, setDescription] = useState("");
  const [recordId, setRecordId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reports = useQuery({
    queryKey: ["patient", patientId, "reports"],
    queryFn: () => patientApi.reports(patientId)
  });

  const records = useQuery({
    queryKey: ["patient", patientId, "records"],
    queryFn: () => patientApi.records(patientId)
  });

  const upload = useMutation({
    mutationFn: () => {
      if (!file) {
        throw new Error("Choose a report file first.");
      }

      return patientApi.uploadReport(patientId, {
        category,
        description: description.trim(),
        recordId: recordId || undefined,
        file
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["patient", patientId, "reports"]
      });
      void queryClient.invalidateQueries({ queryKey: ["doctor", "overview"] });
      setOpen(false);
      setDescription("");
      setFile(null);
      setRecordId("");
      setError(null);
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-navy-900">
            Reports & imaging
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Uploaded reports are immutable and stored privately.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <FileUp className="h-4 w-4" />
          Upload report
        </Button>
      </div>

      {reports.isError ? (
        <div className="mt-4">
          <Alert>{errorMessage(reports.error)}</Alert>
        </div>
      ) : reports.isLoading ? (
        <Spinner label="Loading reports…" />
      ) : reports.data && reports.data.reports.length > 0 ? (
        <div className="mt-4 space-y-2">
          {reports.data.reports.map((report) => {
            const doctor = resolveRef(report.doctorId);
            return (
              <div
                key={report.id}
                className="flex items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                  <FolderOpen className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-navy-900">
                    {report.category} · {report.description}
                  </p>
                  <p className="text-xs text-navy-500">
                    {formatDateTime(report.uploadedAt)}
                    {doctor ? ` · ${doctor.fullName}` : ""}
                  </p>
                </div>
                <a href={downloadUrl(`/reports/${report.id}/file`)}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </a>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState
            title="No reports uploaded"
            description="Attach lab results, imaging, or ECGs to this patient's timeline."
            action={
              <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                Upload the first report
              </Button>
            }
          />
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Upload a report"
        description="PDF, JPEG, or PNG up to 10 MB. Content is validated, not just the extension."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => upload.mutate()}
              loading={upload.isPending}
              disabled={!description.trim() || !file}
            >
              Upload report
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error ? <Alert>{error}</Alert> : null}
          <Field label="Category" required>
            <Select
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as ReportCategory)
              }
            >
              {CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description" required>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What does this report show?"
            />
          </Field>
          <Field label="Link to a record" hint="Optional">
            <Select
              value={recordId}
              onChange={(event) => setRecordId(event.target.value)}
            >
              <option value="">No linked record</option>
              {records.data?.records.map((record) => (
                <option key={record.id} value={record.id}>
                  {record.diagnosis} ·{" "}
                  {new Date(record.encounterDate).toLocaleDateString()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="File" required>
            <Input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Field>
        </div>
      </Modal>
    </Card>
  );
}
