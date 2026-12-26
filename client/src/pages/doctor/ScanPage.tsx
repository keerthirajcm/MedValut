import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser";
import {
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  IdCard,
  Keyboard,
  QrCode,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  PatientAvatar,
  Spinner
} from "../../components/ui";
import { ApiError, patientApi, qrApi } from "../../services/api";
import type { PatientLookupResponse, QrVerifyResponse } from "../../types/api";
import { ageFromDate, errorMessage, formatDateTime } from "../../utils/format";

const PATIENT_CODE_PATTERN = /^MV-\d{4}-\d{6}$/;

function lookupMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 400) return error.message;
    if (error.status === 401) return "Your session has expired. Sign in again to look up patients.";
    if (error.status === 403) return "You do not have permission to look up patients with this account.";
    if (error.status === 404) return "No patient was found with that patient ID. Check the ID and try again.";
    if (error.status >= 500) return "The server could not complete the lookup. Please try again.";
  }
  return errorMessage(error);
}

function verifyMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 400) return error.message;
    if (error.status === 401) return "Your session has expired. Sign in again to verify QR access.";
    if (error.status === 403) return "Only doctor accounts can verify a patient QR code for access.";
    if (error.status >= 500) return "The server could not verify this QR code. Please try again.";
  }
  return errorMessage(error);
}

export default function ScanPage() {
  const queryClient = useQueryClient();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [result, setResult] = useState<QrVerifyResponse | null>(null);

  const [lookupCode, setLookupCode] = useState("");
  const [lookupQuery, setLookupQuery] = useState("");

  const lookup = useQuery({
    queryKey: ["patient-lookup-scan", lookupQuery],
    queryFn: () => patientApi.lookup(lookupQuery),
    enabled: lookupQuery.length > 0,
    retry: false
  });

  const verify = useMutation({
    mutationFn: (token: string) => qrApi.verify(token),
    onSuccess: (data) => {
      setResult(data);
      setTokenError(null);
      setCameraOn(false);
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
    },
    onError: (error) => {
      setTokenError(verifyMessage(error));
      handledRef.current = false;
    }
  });

  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    handledRef.current = false;
    setCameraError(null);
    const reader = new BrowserQRCodeReader();

    void reader
      .decodeFromVideoDevice(undefined, video, (scan, _err, controls) => {
        controlsRef.current = controls;
        if (cancelled || !scan || handledRef.current || verify.isPending) return;
        handledRef.current = true;
        verify.mutate(scan.getText());
      })
      .then((controls) => {
        controlsRef.current = controls;
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCameraError(
          error instanceof Error
            ? error.message
            : "Camera access was denied or is unavailable on this device."
        );
        setCameraOn(false);
      });

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [cameraOn, verify]);

  function stopCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraOn(false);
  }

  function resetVerify() {
    setResult(null);
    setTokenError(null);
    setManualToken("");
    handledRef.current = false;
  }

  function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = lookupCode.trim().toUpperCase();
    setLookupCode(normalized);
    if (!normalized) return;
    setLookupQuery(normalized);
  }

  function submitToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = manualToken.trim();
    if (!token) return;
    if (/^MV-\d{4}-\d{6}$/i.test(token)) {
      setTokenError("That looks like a Patient ID. Use Option 1 (Find patient using Patient ID) above, or paste the QR token printed under the QR code.");
      return;
    }
    if (!token.startsWith("mvh1_") && !token.startsWith("mvh2_")) {
      setTokenError("QR tokens start with mvh1_ or mvh2_. If you have a Patient ID (MV-YYYY-NNNNNN), use the Patient ID search instead.");
      return;
    }
    if (token.length < 20) {
      setTokenError("The QR token looks incomplete. Copy the full token printed under the QR code.");
      return;
    }
    setTokenError(null);
    verify.mutate(token);
  }

  const lookupResult = lookup.data as PatientLookupResponse | undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Patient access"
        title="Find a patient or verify QR access"
        description="Use a Patient ID to locate the patient's identity card, or verify the QR token to get temporary clinical access."
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-navy-950 text-cyan-300">
                <IdCard className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-navy-900">Option 1: Find patient using Patient ID</h2>
                <p className="text-xs text-navy-500">Shows identity details and photo. Protected records still require authorization.</p>
              </div>
            </div>
            <Badge tone="slate">Patient ID</Badge>
          </div>

          <form className="mt-4 space-y-3" onSubmit={submitLookup}>
            <Field label="Patient ID" hint="Example: MV-2026-000003">
              <Input
                value={lookupCode}
                onChange={(event) => setLookupCode(event.target.value.toUpperCase())}
                placeholder="MV-YYYY-NNNNNN"
                autoComplete="off"
                className="font-mono uppercase"
                maxLength={20}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={lookup.isFetching} disabled={!PATIENT_CODE_PATTERN.test(lookupCode.trim().toUpperCase())}>
                <Search className="h-4 w-4" />
                Find patient
              </Button>
              {lookupQuery ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setLookupCode("");
                    setLookupQuery("");
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </form>

          <div className="mt-4">
            {lookup.isFetching ? <Spinner label="Searching for patient..." /> : null}
            {!lookup.isFetching && lookup.isError ? <Alert>{lookupMessage(lookup.error)}</Alert> : null}
            {!lookup.isFetching && !lookup.isError && lookupResult ? (
              <div className="rounded-2xl border border-navy-900/10 bg-navy-50/60 p-4">
                <div className="flex items-start gap-3">
                  <PatientAvatar name={lookupResult.patient.fullName} src={lookupResult.patient.photoUrl ?? undefined} className="h-14 w-14 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-navy-950">{lookupResult.patient.fullName}</p>
                    <p className="mt-0.5 font-mono text-xs text-navy-500">{lookupResult.patient.patientCode}</p>
                    <p className="mt-1 text-xs text-navy-500">
                      {ageFromDate(lookupResult.patient.dateOfBirth) ?? "—"} yrs · {lookupResult.patient.sex ?? "—"} · Blood {lookupResult.patient.bloodGroup ?? "—"}
                    </p>
                  </div>
                  <Badge tone={lookupResult.hasClinicalAccess ? "emerald" : "amber"}>
                    {lookupResult.hasClinicalAccess ? "Authorized" : "ID only"}
                  </Badge>
                </div>

                {lookupResult.hasClinicalAccess ? (
                  <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    <p className="flex items-center gap-1.5 font-medium"><ShieldCheck className="h-3.5 w-3.5" />Clinical access is already active for this patient.</p>
                    {lookupResult.accessExpiresAt ? <p className="mt-1">Temporary QR access until {formatDateTime(lookupResult.accessExpiresAt)}.</p> : null}
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <p className="flex items-center gap-1.5 font-medium"><ShieldAlert className="h-3.5 w-3.5" />No clinical access from Patient ID alone.</p>
                    <p className="mt-1">To view protected medical records, verify the patient&apos;s QR token/card or use an existing authorized treatment relationship.</p>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {lookupResult.hasClinicalAccess ? (
                    <Link to={`/app/patients/${lookupResult.patient.id}`}>
                      <Button size="sm">Open patient file <ArrowRight className="h-4 w-4" /></Button>
                    </Link>
                  ) : (
                    <Button size="sm" variant="secondary" disabled title="Verify the patient's QR token to get temporary clinical access">
                      Records locked
                    </Button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
                <QrCode className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-navy-900">Option 2: Verify access using QR token</h2>
                <p className="text-xs text-navy-500">Scan the card or enter the token printed under the QR code (starts with <span className="font-mono">mvh_</span>).</p>
              </div>
            </div>
            <Badge tone="cyan">QR access</Badge>
          </div>

          {result ? (
            <div className="mt-4 rounded-2xl border border-emerald-600/20 bg-emerald-50/40 p-4">
              <div className="flex items-start gap-3">
                <PatientAvatar name={result.patient.fullName} src={result.patient.photoUrl ?? undefined} className="h-14 w-14 rounded-2xl" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-base font-semibold text-navy-950">{result.patient.fullName}</p>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                  <p className="font-mono text-xs text-navy-500">{result.patient.patientCode}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-navy-600">
                    <ShieldCheck className="h-3.5 w-3.5 text-cyan-600" />
                    Temporary access until {formatDateTime(result.accessExpiresAt)}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={`/app/patients/${result.patient.id}`}>
                  <Button size="sm">Open patient file <ArrowRight className="h-4 w-4" /></Button>
                </Link>
                <Button size="sm" variant="secondary" onClick={resetVerify}>Verify another</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-4 overflow-hidden rounded-2xl border border-navy-900/10 bg-navy-950">
                <div className="relative">
                  <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
                  {!cameraOn ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-navy-950 text-center text-white">
                      <span className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-cyan-300"><ScanLine className="h-6 w-6" /></span>
                      <p className="max-w-xs text-sm text-navy-300">Use camera scan for a physical card, or enter the token manually below.</p>
                    </div>
                  ) : (
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
                      <div className="h-40 w-40 rounded-2xl border-2 border-cyan-300/80 shadow-[0_0_0_9999px_rgba(8,26,47,0.35)]" />
                    </div>
                  )}
                </div>
              </div>

              {cameraError ? <div className="mt-3"><Alert>{cameraError}</Alert></div> : null}

              <div className="mt-3 flex gap-2">
                {cameraOn ? (
                  <Button variant="secondary" onClick={stopCamera} className="flex-1"><CameraOff className="h-4 w-4" />Stop camera</Button>
                ) : (
                  <Button onClick={() => setCameraOn(true)} className="flex-1"><Camera className="h-4 w-4" />Start camera scan</Button>
                )}
              </div>

              <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-[0.18em] text-navy-400">
                <span className="h-px flex-1 bg-navy-900/10" />
                <span>or enter token manually</span>
                <span className="h-px flex-1 bg-navy-900/10" />
              </div>

              <form className="space-y-3" onSubmit={submitToken}>
                <Field label="QR token" hint="Paste the token printed under the QR code. It starts with mvh1_ or mvh2_. This is not the Patient ID.">
                  <Input
                    value={manualToken}
                    onChange={(event) => setManualToken(event.target.value)}
                    placeholder="mvh1_... or mvh2_..."
                    autoComplete="off"
                    className="font-mono"
                  />
                </Field>
                {tokenError ? <Alert>{tokenError}</Alert> : null}
                <Button type="submit" className="w-full" loading={verify.isPending} disabled={manualToken.trim().length < 20}>
                  <Keyboard className="h-4 w-4" />
                  Verify QR token and grant access
                </Button>
              </form>
            </>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-navy-400">
            QR access is temporary (clinic-configured window). Camera scanning needs localhost or HTTPS. If the QR is invalid, revoked, or replaced, ask the patient to show the current identity card.
          </p>
        </Card>
      </div>
    </div>
  );
}
