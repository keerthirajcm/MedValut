import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { FileLock2, Sparkles } from "lucide-react";
import { RecordRow } from "../../components/records";
import {
  Alert,
  Card,
  EmptyState,
  PageHeader,
  Spinner
} from "../../components/ui";
import { patientPortalApi } from "../../services/api";
import { errorMessage } from "../../utils/format";

export default function PatientRecordsPage() {
  const records = useQuery({
    queryKey: ["patient-portal", "records"],
    queryFn: patientPortalApi.records
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="Medical records"
        description="Finalized clinical encounters from your care team. Records are read-only and integrity-protected."
      />

      <Card>
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-cyan-600" />
          <p className="text-xs text-navy-500">
            Draft notes never appear here — only finalized records and their
            addenda.
          </p>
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
              <RecordRow
                key={record.id}
                record={record}
                href={`/portal/records/${record.id}`}
              />
            ))}
          </div>
        ) : (
          <div className="mt-4">
            <EmptyState
              title="No finalized records yet"
              description="When your care team finalizes an encounter, it will appear here."
              action={
                <Link
                  to="/portal"
                  className="text-sm font-semibold text-cyan-800"
                >
                  Back to overview
                </Link>
              }
            />
          </div>
        )}
      </Card>

      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-navy-400">
        <FileLock2 className="h-3.5 w-3.5" />
        Every finalized record is sealed with a SHA-256 hash chain.
      </p>
    </div>
  );
}
