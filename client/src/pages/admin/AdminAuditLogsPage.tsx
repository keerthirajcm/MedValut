import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Search } from "lucide-react";
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import { errorMessage, formatDateTime } from "../../utils/format";
import { resolveRef } from "../../utils/refs";

export default function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [resourceType, setResourceType] = useState("");
  const [page, setPage] = useState(1);

  const logs = useQuery({
    queryKey: ["admin", "audit-logs", page, action, resourceType],
    queryFn: () =>
      adminApi.auditLogs(
        page,
        25,
        action.trim() || undefined,
        resourceType.trim() || undefined
      )
  });

  const totalPages = logs.data
    ? Math.max(
        1,
        Math.ceil(logs.data.pagination.total / logs.data.pagination.limit)
      )
    : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Audit logs"
        description="Append-only record of every security-relevant action. Read-only for administrators."
      />

      <Card>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Action prefix">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
              <Input
                className="pl-9"
                placeholder="e.g. auth.login"
                value={action}
                onChange={(event) => {
                  setAction(event.target.value);
                  setPage(1);
                }}
              />
            </div>
          </Field>
          <Field label="Resource type">
            <Input
              placeholder="e.g. medical_record"
              value={resourceType}
              onChange={(event) => {
                setResourceType(event.target.value);
                setPage(1);
              }}
            />
          </Field>
          <p className="pb-2.5 text-xs text-navy-500">
            {logs.data?.pagination.total ?? 0} entries
          </p>
        </div>

        {logs.isError ? (
          <div className="mt-4">
            <Alert>{errorMessage(logs.error)}</Alert>
          </div>
        ) : logs.isLoading ? (
          <Spinner label="Loading audit trail…" />
        ) : logs.data && logs.data.entries.length > 0 ? (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="border-b border-navy-900/10 text-[10px] uppercase tracking-wide text-navy-400">
                    <th className="pb-2 pr-4 font-semibold">When</th>
                    <th className="pb-2 pr-4 font-semibold">Actor</th>
                    <th className="pb-2 pr-4 font-semibold">Action</th>
                    <th className="pb-2 pr-4 font-semibold">Resource</th>
                    <th className="pb-2 font-semibold">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.data.entries.map((entry) => {
                    const actor = resolveRef(entry.actorId);
                    return (
                      <tr
                        key={entry.id}
                        className="border-b border-navy-900/5 last:border-0"
                      >
                        <td className="py-2.5 pr-4 text-xs text-navy-500">
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td className="py-2.5 pr-4">
                          <p className="text-xs font-semibold text-navy-800">
                            {actor?.name ?? "System"}
                          </p>
                          <p className="text-[10px] text-navy-400">
                            {actor?.email ?? entry.actorRole ?? "—"}
                          </p>
                        </td>
                        <td className="py-2.5 pr-4">
                          <Badge tone="cyan">{entry.action}</Badge>
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-navy-600">
                          <p className="capitalize">{entry.resourceType}</p>
                          {entry.resourceId ? (
                            <p className="font-mono text-[10px] text-navy-400">
                              {entry.resourceId}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-2.5 font-mono text-[10px] text-navy-500">
                          {entry.ip ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-navy-500">
              <span>
                Page {logs.data.pagination.page} of {totalPages}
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
              title="No audit entries match"
              description="Adjust the filters to widen the search."
              action={<Activity className="h-5 w-5 text-navy-400" />}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
