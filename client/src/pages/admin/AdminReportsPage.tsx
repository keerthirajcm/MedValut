import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, FileText, RefreshCw } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Select,
  Spinner
} from "../../components/ui";
import { adminApi, reportFileUrl } from "../../services/api";
import type { ReportCategory } from "../../types/api";
import { errorMessage, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

const CATEGORIES: ReportCategory[] = [
  "X-ray",
  "MRI",
  "CT Scan",
  "Ultrasound",
  "ECG",
  "Blood Test",
  "Other"
];

export default function AdminReportsPage() {
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);

  const reports = useQuery({
    queryKey: ["admin", "reports", page, category],
    queryFn: () => adminApi.reports(page, 25, category || undefined)
  });

  const totalPages = reports.data
    ? Math.max(
        1,
        Math.ceil(reports.data.pagination.total / reports.data.pagination.limit)
      )
    : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Reports"
        description="Read-only oversight of uploaded imaging and laboratory reports."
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
        <div className="flex flex-wrap items-center gap-3">
          <Select
            className="max-w-xs"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <span className="text-xs text-navy-500">
            {reports.data?.pagination.total ?? 0} reports
          </span>
        </div>

        {reports.isError ? (
          <div className="mt-4 space-y-3">
            <Alert>{errorMessage(reports.error)}</Alert>
            <Button variant="secondary" size="sm" onClick={() => void reports.refetch()}>
              Try again
            </Button>
          </div>
        ) : reports.isLoading ? (
          <Spinner label="Loading reports..." />
        ) : reports.data && reports.data.reports.length > 0 ? (
          <>
            <div className="mt-4 space-y-2">
              {reports.data.reports.map((report) => {
                const doctor = resolveRef(report.doctorId);
                return (
                  <div
                    key={report.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-900/8 px-4 py-3"
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-cyan-50 text-cyan-700">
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
                        {doctor?.fullName ?? "Care team"} • {formatDateTime(report.uploadedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={reportFileUrl(report.id, false)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-navy-900/10 px-3 py-1.5 text-xs font-semibold text-navy-700 transition hover:bg-navy-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </a>
                      <a
                        href={reportFileUrl(report.id, true)}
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

            <div className="mt-4 flex items-center justify-between text-xs text-navy-500">
              <span>
                Page {reports.data.pagination.page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="rounded-full border border-navy-900/10 px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-full border border-navy-900/10 px-3 py-1.5 font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-4">
            <EmptyState
              title="No reports found"
              description="Reports uploaded by doctors will appear here."
            />
          </div>
        )}
      </Card>
    </div>
  );
}

