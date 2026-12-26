import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from "../../components/ui";
import { doctorApplicationApi } from "../../services/api";
import { errorMessage, formatDateTime } from "../../utils/format";

function statusTone(status: string) {
  switch (status) {
    case "approved": return "green";
    case "rejected": return "rose";
    case "correction_required": return "amber";
    case "under_review": return "cyan";
    case "submitted": return "cyan";
    default: return "slate";
  }
}

export default function AdminApplicationsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");

  const list = useQuery({
    queryKey: ["admin", "doctor-applications", { search, status }],
    queryFn: () => doctorApplicationApi.list({ search: search || undefined, status: status || undefined, page: 1, pageSize: 50 })
  });

  const detail = useQuery({
    queryKey: ["admin", "doctor-application", selectedId],
    queryFn: () => doctorApplicationApi.get(selectedId!),
    enabled: Boolean(selectedId)
  });

  const act = useMutation({
    mutationFn: async (input: any) => {
      if (input.action === "approve") return doctorApplicationApi.approve(selectedId!, note);
      if (input.action === "resend") return doctorApplicationApi.resendCredentials(selectedId!);
      return doctorApplicationApi.review(selectedId!, input);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "doctor-applications"] });
      await qc.invalidateQueries({ queryKey: ["admin", "doctor-application", selectedId] });
    }
  });

  const apps = (list.data?.applications ?? []) as any[];
  const stats = list.data?.stats;
  const selected = detail.data?.application as any;

  const rows = useMemo(() => apps, [apps]);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Administration" title="Doctor applications" description="Review doctor registrations, verify documents, request corrections, and approve accounts. Doctor IDs are assigned only on approval." />
      {list.error ? <Alert tone="rose" title="Could not load applications">{errorMessage(list.error)}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Total", stats?.total ?? 0],
          ["Pending", stats?.pending ?? 0],
          ["Under review", stats?.underReview ?? 0],
          ["Correction", stats?.correctionRequired ?? 0],
          ["Approved", stats?.approved ?? 0],
          ["Rejected", stats?.rejected ?? 0]
        ].map(([label, value]) => (
          <Card key={String(label)}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold text-brand-navy">{value as number}</p></Card>
        ))}
      </div>

      <Card className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[1fr_220px]">
          <Field label="Search"><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email, ref, reg. no., doctor ID" /></Field>
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="pending_email_verification">Pending email verification</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under review</option>
              <option value="correction_required">Correction required</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </Select>
          </Field>
        </div>
        {list.isLoading ? <div className="py-8"><Spinner label="Loading applications..." /></div> : rows.length === 0 ? <EmptyState title="No applications found" description="New doctor registrations will appear here." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th>Ref</th><th>Doctor</th><th>Specialization</th><th>Status</th><th>Submitted</th><th>Doctor ID</th><th></th></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td className="font-medium text-brand-navy">{a.applicationRef}</td>
                    <td><div><p className="font-medium text-slate-900">{a.fullName}</p><p className="text-xs text-slate-500">{a.email}</p></div></td>
                    <td>{a.specialization}</td>
                    <td><Badge tone={statusTone(a.status) as any}>{a.status}</Badge></td>
                    <td>{a.submittedAt ? formatDateTime(a.submittedAt) : "—"}</td>
                    <td>{a.assignedDoctorCode || "—"}</td>
                    <td><Button variant="secondary" onClick={() => { setSelectedId(a.id); setNote(""); setMessage(""); }}>Review</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(selectedId)} onClose={() => setSelectedId(null)} title={selected ? `Application ${selected.applicationRef}` : "Application"} width="xl">
        {detail.isLoading || !selected ? <div className="py-8"><Spinner label="Loading application..." /></div> : (
          <div className="space-y-4">
            {act.error ? <Alert tone="rose" title="Action failed">{errorMessage(act.error)}</Alert> : null}
            {act.data?.credentialDelivery ? (
              <Alert tone={act.data.credentialDelivery.emailSent ? "green" : "amber"} title={act.data.credentialDelivery.emailSent ? "Credential email sent" : "Credential email not sent"}>
                {act.data.credentialDelivery.emailSent ? `Temporary password expires at ${formatDateTime(act.data.credentialDelivery.temporaryPasswordExpiresAt)}.` : (act.data.credentialDelivery.emailError || "Email delivery failed. Account was preserved; you can reissue credentials.")}
              </Alert>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2 text-sm">
              <Card className="space-y-1"><p><span className="font-semibold">Name:</span> {selected.fullName}</p><p><span className="font-semibold">Email:</span> {selected.email} ({selected.emailVerifiedAt ? "verified" : "not verified"})</p><p><span className="font-semibold">Mobile:</span> {selected.mobile}</p><p><span className="font-semibold">Gender/DOB:</span> {selected.gender} / {selected.dateOfBirth ? formatDateTime(selected.dateOfBirth) : "—"}</p><p><span className="font-semibold">Address:</span> {selected.address}, {selected.city}, {selected.state} - {selected.pinCode}</p></Card>
              <Card className="space-y-1"><p><span className="font-semibold">Qualification:</span> {selected.medicalQualification}</p><p><span className="font-semibold">Specialization:</span> {selected.specialization}</p><p><span className="font-semibold">Experience:</span> {selected.yearsOfExperience} years</p><p><span className="font-semibold">Council:</span> {selected.medicalCouncilName}</p><p><span className="font-semibold">Reg. no.:</span> {selected.medicalRegistrationNumber} ({selected.medicalRegistrationYear})</p><p><span className="font-semibold">Hospital:</span> {selected.hospitalName}</p></Card>
            </div>
            <Card className="space-y-3">
              <p className="text-sm font-semibold text-brand-navy">Documents</p>
              <div className="space-y-2">
                {(selected.documents || []).map((doc: any) => (
                  <div key={doc.fileId} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{doc.label}</p>
                      <p className="text-xs text-slate-500">{doc.originalName} • {doc.verificationStatus}</p>
                      {doc.reviewerNote ? <p className="text-xs text-amber-700">Note: {doc.reviewerNote}</p> : null}
                    </div>
                    <div className="flex gap-2">
                      <a className="text-sm font-semibold text-brand-navy hover:text-brand-teal" href={doctorApplicationApi.documentUrl(selected.id, doc.fileId)} target="_blank" rel="noreferrer">View</a>
                      <a className="text-sm font-semibold text-brand-navy hover:text-brand-teal" href={doctorApplicationApi.documentUrl(selected.id, doc.fileId, true)} target="_blank" rel="noreferrer">Download</a>
                      <Button variant="secondary" onClick={() => act.mutate({ action: "save_review", documentReviews: [{ fileId: doc.fileId, status: "verified" }] })}>Mark verified</Button>
                      <Button variant="danger" onClick={() => { const reason = window.prompt("Reason for marking invalid?") || "Invalid"; act.mutate({ action: "save_review", documentReviews: [{ fileId: doc.fileId, status: "invalid", note: reason }] }); }}>Mark invalid</Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Admin review notes"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Internal notes / approval note" /></Field>
              <Field label="Correction / rejection message"><Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Required for correction or rejection" /></Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" loading={act.isPending} onClick={() => act.mutate({ action: "mark_under_review", notes: note })}>Mark under review</Button>
              <Button variant="secondary" loading={act.isPending} onClick={() => act.mutate({ action: "request_correction", message, notes: note })}>Request correction</Button>
              <Button variant="danger" loading={act.isPending} onClick={() => act.mutate({ action: "reject", message, notes: note })}>Reject</Button>
              <Button loading={act.isPending} onClick={() => act.mutate({ action: "approve" })}>Approve & assign Doctor ID</Button>
              {selected.status === "approved" ? <Button variant="secondary" loading={act.isPending} onClick={() => act.mutate({ action: "resend" })}>Resend / reissue credentials</Button> : null}
            </div>
            <div className="text-xs text-slate-500">
              <p>Status: {selected.status} • Credential delivery: {selected.credentialDeliveryStatus || "n/a"} {selected.credentialEmailError ? `• Error: ${selected.credentialEmailError}` : ""}</p>
              {selected.assignedDoctorCode ? <p>Assigned Doctor ID: {selected.assignedDoctorCode}</p> : null}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
