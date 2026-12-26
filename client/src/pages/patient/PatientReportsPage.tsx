import { useQuery } from "@tanstack/react-query";
import { Download, Eye, FileText, RefreshCw, ShieldCheck } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Spinner
} from "../../components/ui";
import { patientPortalApi, patientReportFileUrl } from "../../services/api";
import { errorMessage, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function PatientReportsPage() {
  const reports = useQuery({
    queryKey: ["patient-portal", "reports"],
    queryFn: patientPortalApi.reports
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Patient portal"
        title="Reports"
        description="Imaging and laboratory reports shared with you by your care team."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void reports.refetch()}
            disabled={reports.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${reports.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      <Card>
        {reports.isError ? (
          <div className="space-y-3">
            <Alert>{errorMessage(reports.error)}</Alert>
            <Button variant="secondary" size="sm" onClick={() => void reports.refetch()}>
              Try again
            </Button>
          </div>
        ) : reports.isLoading ? (
          <Spinner label="Loading reports..." />
        ) : reports.data && reports.data.reports.length > 0 ? (
          <div className="space-y-2">
            {reports.data.reports.map((report) => {
              const doctor = resolveRef(report.doctorId);
              return (
                <div
                  key={report.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cyan-50 text-cyan-700">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {report.description}
                      </p>
                      <Badge tone="cyan">{report.category}</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-navy-400">
                      Uploaded by {doctor?.fullName ?? "Care team"} •{" "}
                      {formatDateTime(report.uploadedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={patientReportFileUrl(report.id, false)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View report
                    </a>
                    <a
                      href={patientReportFileUrl(report.id, true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No medical reports available yet."
            description="Reports uploaded by your care team will appear here."
          />
        )}
      </Card>

      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-navy-400">
        <ShieldCheck className="h-3.5 w-3.5" />
        Report access is authenticated and files are never served from public storage.
      </p>
    </div>
  );
}

