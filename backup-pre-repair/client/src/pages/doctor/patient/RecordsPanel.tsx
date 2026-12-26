import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileLock2, Lock, Plus, ScrollText } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Spinner
} from "../../../components/ui";
import { RecordStatusBadge } from "../../../components/records";
import { patientApi } from "../../../services/api";
import type { MedicalRecord } from "../../../types/api";
import { errorMessage, formatDate, formatDateTime } from "../../../utils/format";
import RecordDialog from "../RecordDialog";

export default function RecordsPanel({ patientId }: { patientId: string }) {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selected, setSelected] = useState<MedicalRecord | null>(null);

  const records = useQuery({
    queryKey: ["patient", patientId, "records"],
    queryFn: () => patientApi.records(patientId)
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["patient", patientId, "records"]
    });
    void queryClient.invalidateQueries({ queryKey: ["doctor", "overview"] });
    void queryClient.invalidateQueries({ queryKey: ["doctor", "history"] });
  };

  const openNew = () => {
    setSelected(null);
    setDialogOpen(true);
  };

  const openRecord = (record: MedicalRecord) => {
    setSelected(record);
    setDialogOpen(true);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-navy-900">
            Medical records
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Draft freely. Finalize once — then extend only with addenda.
          </p>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="h-4 w-4" />
          New record
        </Button>
      </div>

      {records.isError ? (
        <div className="mt-4">
          <Alert>{errorMessage(records.error)}</Alert>
        </div>
      ) : records.isLoading ? (
        <Spinner label="Loading records…" />
      ) : records.data && records.data.records.length > 0 ? (
        <div className="mt-4 space-y-2">
          {records.data.records.map((record) => (
            <button
              key={record.id}
              type="button"
              onClick={() => openRecord(record)}
              className="flex w-full items-start gap-3 rounded-xl border border-navy-900/8 px-4 py-3.5 text-left transition hover:border-cyan-600/30 hover:bg-cyan-50/30"
            >
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-navy-50 text-navy-500">
                {record.status === "finalized" ? (
                  <FileLock2 className="h-4 w-4" />
                ) : (
                  <ScrollText className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-navy-900">
                    {record.diagnosis}
                  </p>
                  <RecordStatusBadge status={record.status} />
                </div>
                <p className="mt-0.5 text-xs text-navy-500">
                  Encounter {formatDate(record.encounterDate)} · Updated{" "}
                  {formatDateTime(record.updatedAt)}
                </p>
                {record.chiefComplaint ? (
                  <p className="mt-1 line-clamp-1 text-xs text-navy-600">
                    {record.chiefComplaint}
                  </p>
                ) : null}
              </div>
              {record.status === "finalized" ? (
                <span className="mt-1 hidden items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 sm:inline-flex">
                  <Lock className="h-3 w-3" />
                  Immutable
                </span>
              ) : (
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                  Editable
                </span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-4">
          <EmptyState
            title="No medical records"
            description="Start a new encounter note for this patient."
            action={
              <Button size="sm" variant="secondary" onClick={openNew}>
                <Plus className="h-4 w-4" />
                Create the first record
              </Button>
            }
          />
        </div>
      )}

      <RecordDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        patientId={patientId}
        record={selected}
        onChanged={invalidate}
      />
    </Card>
  );
}
