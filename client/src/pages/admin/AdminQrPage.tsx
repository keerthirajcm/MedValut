import { useDeferredValue, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, QrCode, RefreshCw, Search, ShieldOff } from "lucide-react";
import { HealthCard } from "../../components/HealthCard";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Spinner
} from "../../components/ui";
import { adminApi } from "../../services/api";
import type { PatientSummary } from "../../types/api";
import { downloadHealthCardPng, healthCardFileName } from "../../utils/downloadHealthCard";
import { errorMessage, formatDate } from "../../utils/format";

function patientName(patient: PatientSummary | string): string {
  return typeof patient === "string" ? patient : patient.fullName;
}

function patientCode(patient: PatientSummary | string): string {
  return typeof patient === "string" ? "" : patient.patientCode;
}

function patientBloodGroup(patient: PatientSummary | string): string | null {
  return typeof patient === "string" ? null : (patient.bloodGroup ?? null);
}

function clock(value?: string | null): string {
  if (!value) {
    return "";
  }

  return new Date(value).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

export default function AdminQrPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<
    "all" | "active" | "revoked" | "replaced"
  >("all");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [year, setYear] = useState("");
  const [date, setDate] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<{
    patient: string;
    patientCode: string;
    bloodGroup: string | null;
    qrImage: string;
    issuedAt: string;
    rotated: boolean;
  } | null>(null);
  const [downloadingPreview, setDownloadingPreview] = useState(false);

  const filters = {
    page,
    limit: 25,
    status,
    search: deferredSearch.trim() || undefined,
    year: year || undefined,
    date: date || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    sort
  };

  const tokens = useQuery({
    queryKey: ["admin", "qr", filters],
    queryFn: () => adminApi.qrTokens(filters)
  });

  const retrieve = useMutation({
    mutationFn: (patientId: string) => adminApi.retrieveQr(patientId),
    onSuccess: (result, patientId) => {
      const source = tokens.data?.tokens.find((token) => token.patientId === patientId)?.patient ?? result.patient;
      setPreview({
        patient: typeof source === "string" ? source : source.fullName,
        patientCode: typeof source === "string" ? result.patient.patientCode : source.patientCode,
        bloodGroup: typeof source === "string" ? (result.patient.bloodGroup ?? null) : (source.bloodGroup ?? null),
        qrImage: result.qrImage,
        issuedAt: result.issuedAt,
        rotated: false
      });
    }
  });

  const rotate = useMutation({
    mutationFn: (patientId: string) => adminApi.rotateQr(patientId),
    onSuccess: (result, patientId) => {
      const source = tokens.data?.tokens.find((token) => token.patientId === patientId)?.patient;
      setPreview({
        patient: source ? patientName(source) : "Patient",
        patientCode: source ? patientCode(source) : "",
        bloodGroup: source ? patientBloodGroup(source) : null,
        qrImage: result.qrImage,
        issuedAt: result.issuedAt,
        rotated: true
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "qr"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
    }
  });

  const revoke = useMutation({
    mutationFn: (patientId: string) => adminApi.revokeQr(patientId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "qr"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
    }
  });

  const handleDownloadPreview = async () => {
    if (!preview) return;
    setDownloadingPreview(true);
    try {
      await downloadHealthCardPng({
        fullName: preview.patient,
        patientCode: preview.patientCode || "health-card",
        bloodGroup: preview.bloodGroup,
        qrImage: preview.qrImage,
        fileName: healthCardFileName(preview.patientCode || "health-card")
      });
    } finally {
      setDownloadingPreview(false);
    }
  };

  const totalPages = tokens.data
    ? Math.max(
        1,
        Math.ceil(tokens.data.pagination.total / tokens.data.pagination.limit)
      )
    : 1;

  const resetPage = () => setPage(1);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="QR management"
        description="Search and audit patient QR issuance, filter by status or creation date, then rotate or revoke a card. Raw tokens are never stored or logged."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="min-w-0">
          <div className="flex flex-wrap items-end gap-2">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Search by patient name or ID</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
              <Input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  resetPage();
                }}
                placeholder="Search patient name or ID..."
                className="pl-9"
              />
            </label>
            <Select
              className="max-w-[150px]"
              value={status}
              onChange={(event) => {
                setStatus(
                  event.target.value as
                    | "all"
                    | "active"
                    | "revoked"
                    | "replaced"
                );
                resetPage();
              }}
            >
              <option value="all">All tokens</option>
              <option value="active">Active</option>
              <option value="replaced">Replaced (rotated)</option>
              <option value="revoked">Revoked</option>
            </Select>
            <Select
              className="max-w-[140px]"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as "newest" | "oldest");
                resetPage();
              }}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </Select>
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-navy-600">
              <span className="mb-1 block">Year</span>
              <Input
                type="number"
                min="2000"
                max="2100"
                value={year}
                onChange={(event) => {
                  setYear(event.target.value);
                  resetPage();
                }}
                placeholder="YYYY"
                className="w-24"
              />
            </label>
            <label className="text-xs font-medium text-navy-600">
              <span className="mb-1 block">Created on</span>
              <Input
                type="date"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  resetPage();
                }}
              />
            </label>
            <label className="text-xs font-medium text-navy-600">
              <span className="mb-1 block">From</span>
              <Input
                type="date"
                value={dateFrom}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  resetPage();
                }}
              />
            </label>
            <label className="text-xs font-medium text-navy-600">
              <span className="mb-1 block">To</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  resetPage();
                }}
              />
            </label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch("");
                setStatus("all");
                setYear("");
                setDate("");
                setDateFrom("");
                setDateTo("");
                setSort("newest");
                resetPage();
              }}
            >
              Reset
            </Button>
            <span className="ml-auto text-xs text-navy-500">
              {tokens.data?.pagination.total ?? 0} token records
            </span>
          </div>

          {tokens.isError ? (
            <div className="mt-4">
              <Alert>{errorMessage(tokens.error)}</Alert>
            </div>
          ) : tokens.isLoading ? (
            <Spinner label="Loading QR tokens..." />
          ) : tokens.data && tokens.data.tokens.length > 0 ? (
            <>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-navy-900/10 text-[10px] uppercase tracking-wide text-navy-400">
                      <th className="pb-2 pr-4 font-semibold">Patient</th>
                      <th className="pb-2 pr-4 font-semibold">Patient ID</th>
                      <th className="pb-2 pr-4 font-semibold">Status</th>
                      <th className="pb-2 pr-4 font-semibold">Created date</th>
                      <th className="pb-2 pr-4 font-semibold">Created time</th>
                      <th className="pb-2 pr-4 font-semibold">Last rotation</th>
                      <th className="pb-2 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tokens.data.tokens.map((token) => (
                      <tr
                        key={token.id}
                        className="border-b border-navy-900/5 last:border-0"
                      >
                        <td className="py-3 pr-4 font-semibold text-navy-900">
                          {patientName(token.patient)}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-navy-600">
                          {patientCode(token.patient)}
                        </td>
                        <td className="py-3 pr-4">
                          <Badge
                            tone={
                              token.status === "active"
                                ? "green"
                                : token.rotatedAt
                                  ? "amber"
                                  : "slate"
                            }
                          >
                            {token.status === "revoked" && token.rotatedAt
                              ? "replaced"
                              : token.status}
                          </Badge>
                          {token.revokedAt ? (
                            <p className="mt-0.5 text-[10px] text-navy-400">
                              {formatDate(token.revokedAt)}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-3 pr-4 text-xs text-navy-500">
                          {formatDate(token.issuedAt)}
                        </td>
                        <td className="py-3 pr-4 text-xs text-navy-500">
                          {clock(token.issuedAt)}
                        </td>
                        <td className="py-3 pr-4 text-xs text-navy-500">
                          {token.rotatedAt ? formatDate(token.rotatedAt) : "-"}
                        </td>
                        <td className="py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={retrieve.isPending}
                              onClick={() => retrieve.mutate(token.patientId)}
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              View
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={rotate.isPending}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Rotate the QR card for ${patientName(
                                      token.patient
                                    )}? Existing tokens will be revoked.`
                                  )
                                ) {
                                  rotate.mutate(token.patientId);
                                }
                              }}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Rotate
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              loading={revoke.isPending}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Revoke all active QR tokens for ${patientName(
                                      token.patient
                                    )}?`
                                  )
                                ) {
                                  revoke.mutate(token.patientId);
                                }
                              }}
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                              Revoke
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between text-xs text-navy-500">
                <span>
                  Page {tokens.data.pagination.page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() =>
                      setPage((current) => Math.max(1, current - 1))
                    }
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
                title="No QR tokens match these filters"
                description="Try a different patient, status, or date range. Tokens appear when a patient card is issued or rotated."
              />
            </div>
          )}

          {retrieve.isError ? (
            <div className="mt-3">
              <Alert>{errorMessage(retrieve.error)}</Alert>
            </div>
          ) : null}
          {rotate.isError ? (
            <div className="mt-3">
              <Alert>{errorMessage(rotate.error)}</Alert>
            </div>
          ) : null}
          {revoke.isError ? (
            <div className="mt-3">
              <Alert>{errorMessage(revoke.error)}</Alert>
            </div>
          ) : null}
        </Card>

        <Card className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-cyan-700" />
              <h2 className="text-sm font-semibold text-navy-900">
                {preview?.rotated ? "Latest rotation" : "QR card preview"}
              </h2>
            </div>
            {preview ? (
              <Button variant="ghost" size="sm" loading={downloadingPreview} onClick={() => void handleDownloadPreview()}>
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            ) : null}
          </div>
          {retrieve.isPending ? (
            <Spinner label="Retrieving the patient's active QR card..." />
          ) : preview ? (
            <div className="mt-3 min-w-0 space-y-3">
              <HealthCard
                fullName={preview.patient}
                patientCode={preview.patientCode || "—"}
                bloodGroup={preview.bloodGroup}
                qrImage={preview.qrImage}
              />
              <p className="text-center text-[10px] text-navy-400">
                Issued {formatDate(preview.issuedAt)} {clock(preview.issuedAt)}
              </p>
              <p className="text-[11px] text-navy-500">
                {preview.rotated
                  ? "The previous card was revoked and a fresh card derived. "
                  : "This is the active card, re-derived on demand. "}
                The raw token is never stored: only a SHA-256 hash and a short
                prefix are retained in the database.
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-navy-500">
              View a patient's active card, or rotate it to revoke the old card
              and generate a fresh QR image here. Existing cards remain visible
              to their owner until rotated or revoked.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

