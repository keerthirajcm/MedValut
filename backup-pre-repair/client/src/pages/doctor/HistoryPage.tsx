import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileLock2, Search } from "lucide-react";
import { RecordRow } from "../../components/records";
import {
  Alert,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Spinner
} from "../../components/ui";
import { doctorApi } from "../../services/api";
import { errorMessage } from "../../utils/format";
import { refId, resolveRef } from "../../utils/refs";

export default function HistoryPage() {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search).trim().toLowerCase();

  const history = useQuery({
    queryKey: ["doctor", "history"],
    queryFn: doctorApi.history
  });

  const records = (history.data?.records ?? []).filter((record) => {
    if (!deferredSearch) {
      return true;
    }

    const patient = resolveRef(record.patientId);
    return (
      record.diagnosis.toLowerCase().includes(deferredSearch) ||
      (patient?.fullName.toLowerCase().includes(deferredSearch) ?? false) ||
      (patient?.patientCode.toLowerCase().includes(deferredSearch) ?? false)
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sealed clinical output"
        title="Treatment history"
        description="Every record you have finalized, newest first. Sealed records are immutable."
      />

      <Card className="p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by patient, medical ID, or diagnosis…"
            className="pl-10"
            aria-label="Filter history"
          />
        </div>
      </Card>

      {history.isError ? (
        <Alert>{errorMessage(history.error)}</Alert>
      ) : history.isLoading ? (
        <Spinner label="Loading treatment history…" />
      ) : records.length > 0 ? (
        <div className="space-y-2">
          {records.map((record) => {
            const patientId = refId(record.patientId);
            return (
              <RecordRow
                key={record.id}
                record={record}
                showPatient
                href={`/app/patients/${patientId}?tab=records`}
              />
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={search ? "No matching records" : "No finalized records"}
          description={
            search
              ? "Try a different name or diagnosis."
              : "Finalize an encounter to add it to your sealed history."
          }
        />
      )}

      {history.data ? (
        <p className="flex items-center gap-1.5 text-xs text-navy-400">
          <FileLock2 className="h-3.5 w-3.5" />
          {history.data.records.length} sealed record
          {history.data.records.length === 1 ? "" : "s"} visible.
        </p>
      ) : null}
    </div>
  );
}
