import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Field, Input, PageHeader } from "../components/ui";
import { authApi } from "../services/api";
import { errorMessage } from "../utils/format";

export default function DoctorApplicationStatusPage({ verifyMode = false }: { verifyMode?: boolean }) {
  const [params] = useSearchParams();
  const [ref, setRef] = useState(params.get("ref") || "");
  const [token, setToken] = useState(params.get("token") || "");
  const [verified, setVerified] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const status = useQuery({
    queryKey: ["doctor-application-status", ref, token],
    queryFn: () => authApi.doctorApplicationStatus(ref.trim(), token.trim()),
    enabled: Boolean(ref.trim() && token.trim() && !verifyMode)
  });

  const verify = useMutation({
    mutationFn: async () => authApi.verifyDoctorApplicationEmail(token.trim()),
    onSuccess: (data) => setVerified(`Email verified. Application status: ${data.application?.status || "submitted"}.`),
    onError: (err) => setVerifyError(errorMessage(err))
  });

  useEffect(() => {
    if (verifyMode && token && !verify.isPending && !verified && !verifyError) {
      verify.mutate();
    }
  }, [verifyMode, token]);

  const app = (status.data as any)?.application;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Card className="space-y-5">
        <PageHeader eyebrow="Doctor registration" title={verifyMode ? "Verify application email" : "Track doctor application"} description="Use your application reference and tracking token from the submission screen. Doctor IDs are issued only after admin approval." />
        {verifyMode ? (
          <>
            {verify.isPending ? <Alert tone="cyan" title="Verifying email">Please wait...</Alert> : null}
            {verified ? <Alert tone="green" title="Email verified">{verified}</Alert> : null}
            {verifyError ? <Alert tone="rose" title="Verification failed">{verifyError}</Alert> : null}
            <div className="text-sm text-slate-700">
              <p>You can now track your application after it is submitted for admin review.</p>
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Application reference"><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="MV-APP-2026-000001" /></Field>
              <Field label="Tracking token"><Input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste tracking token" /></Field>
            </div>
            <div className="flex gap-3">
              <Button onClick={() => status.refetch()} loading={status.isFetching}>Check status</Button>
              <Link to="/login" className="inline-flex items-center text-sm font-semibold text-slate-600 hover:text-brand-navy">Back to login</Link>
            </div>
            {status.error ? <Alert tone="rose" title="Could not load application">{errorMessage(status.error)}</Alert> : null}
            {app ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700 space-y-2">
                <p><span className="font-semibold">Reference:</span> {app.applicationRef}</p>
                <p><span className="font-semibold">Status:</span> {app.status}</p>
                <p><span className="font-semibold">Email verified:</span> {app.emailVerifiedAt ? "Yes" : "No"}</p>
                <p><span className="font-semibold">Submitted:</span> {app.submittedAt || "Not submitted yet"}</p>
                {app.correctionMessage ? <Alert tone="amber" title="Correction required">{app.correctionMessage}</Alert> : null}
                {app.rejectionReason ? <Alert tone="rose" title="Application rejected">{app.rejectionReason}</Alert> : null}
                {app.assignedDoctorCode ? <Alert tone="green" title="Approved">Assigned Doctor ID: {app.assignedDoctorCode}</Alert> : null}
                <p><span className="font-semibold">Credential email:</span> {app.credentialDeliveryStatus || "not_required"}</p>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
