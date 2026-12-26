import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, FileLock2, Lock } from "lucide-react";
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
import { adminApi } from "../../services/api";
import { errorMessage, formatDate, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function AdminRecordsPage() {
  const [page, setPage] = useState(1);
  const records = useQuery({
    queryKey: ["admin", "records", page],
    queryFn: () => adminApi.records(page, 25)
  });

  const totalPages = records.data
    ? Math.max(1, Math.ceil(records.data.pagination.total / records.data.pagination.limit))
    : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Finalized records"
        description="Read-only oversight of sealed clinical records. Drafts and working notes are never visible to administrators."
      />

      <div className="flex items-center gap-2 rounded-2xl border border-cyan-200 bg-cyan-50/60 px-4 py-3 text-sm text-cyan-900">
        <Lock className="h-4 w-4 shrink-0" />
        Every record below is immutable. Addenda appear after the original
        content, and the audit trail is append-only.
      </div>

      {records.isError ? (
        <Alert>{errorMessage(records.error)}</Alert>
      ) : records.isLoading ? (
        <Spinner label="Loading finalized records…" />
      ) : records.data && records.data.records.length > 0 ? (
        <>
          <Card className="p-0">
            <div className="divide-y divide-navy-900/8">
              {records.data.records.map((record) => {
                const patient = resolveRef(record.patientId);
                const doctor = resolveRef(record.doctorId);
                return (
                  <Link
                    key={record.id}
                    to={`/admin/records/${record.id}`}
                    className="flex items-center gap-4 px-5 py-4 transition hover:bg-cyan-50/30"
                  >
                    {patient ? (
                      <PatientAvatar name={patient.fullName} size="sm" />
                    ) : (
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-navy-50 text-navy-400">
                        <FileLock2 className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-navy-900">
                          {patient?.fullName ?? "Patient"}
                        </p>
                        <Badge tone="green">
                          <Lock className="h-3 w-3" />
                          Finalized
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-navy-500">
                        {record.diagnosis}
                        {doctor ? ` · ${doctor.fullName}` : ""}
                        {patient ? ` · ${patient.patientCode}` : ""}
                      </p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="text-xs font-medium text-navy-700">
                        {formatDate(record.finalizedAt)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-navy-400">
                        Sealed
                      </p>
                    </div>
                    <span className="text-navy-300">→</span>
                  </Link>
                );
              })}
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-navy-500">
              Page {records.data.pagination.page} of {totalPages} ·{" "}
              {records.data.pagination.total} finalized record
              {records.data.pagination.total === 1 ? "" : "s"}
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          title="No finalized records"
          description="Doctors' sealed records will appear in this read-only view."
        />
      )}

      {records.data ? (
        <p className="text-[11px] text-navy-400">
          Snapshot generated {formatDateTime(new Date().toISOString())}
        </p>
      ) : null}
    </div>
  );
}
