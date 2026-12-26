import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { BrowserQRCodeReader, type IScannerControls } from "@zxing/browser";
import {
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  QrCode,
  ScanLine,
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
  PatientAvatar
} from "../../components/ui";
import { qrApi } from "../../services/api";
import type { QrVerifyResponse } from "../../types/api";
import { ageFromDate, errorMessage, formatDateTime } from "../../utils/format";

export default function ScanPage() {
  const queryClient = useQueryClient();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [result, setResult] = useState<QrVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const verify = useMutation({
    mutationFn: qrApi.verify,
    onSuccess: (data) => {
      setResult(data);
      setCameraOn(false);
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      void queryClient.invalidateQueries({ queryKey: ["doctor", "overview"] });
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  const stopCamera = () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraOn(false);
  };

  useEffect(() => {
    if (!cameraOn) {
      return;
    }

    let cancelled = false;
    handledRef.current = false;
    setCameraError(null);

    const reader = new BrowserQRCodeReader();

    const start = async () => {
      if (!videoRef.current) {
        return;
      }

      try {
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (scanResult) => {
            if (!scanResult || handledRef.current) {
              return;
            }

            handledRef.current = true;
            verify.mutate(scanResult.getText());
          }
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
      } catch (scanError) {
        if (cancelled) {
          return;
        }

        setCameraOn(false);
        setCameraError(
          scanError instanceof Error
            ? scanError.message
            : "The camera could not be started. Check permissions and try again."
        );
      }
    };

    void start();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn]);

  const reset = () => {
    setResult(null);
    setError(null);
    setManualToken("");
    handledRef.current = false;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Consent at the point of care"
        title="Scan a patient card"
        description="A successful scan opens a temporary access grant and is recorded in the audit trail."
      />

      {result ? (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <Card>
            <div className="flex items-start gap-4">
              <PatientAvatar name={result.patient.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-navy-950">
                    {result.patient.fullName}
                  </h2>
                  <Badge tone="green">
                    <CheckCircle2 className="h-3 w-3" />
                    Access granted
                  </Badge>
                </div>
                <p className="mt-0.5 text-sm text-navy-500">
                  {result.patient.patientCode}
                </p>

                <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  {[
                    [
                      "Age",
                      ageFromDate(result.patient.dateOfBirth) !== null
                        ? `${ageFromDate(result.patient.dateOfBirth)} yrs`
                        : "—"
                    ],
                    ["Sex", result.patient.sex ?? "—"],
                    ["Blood", result.patient.bloodGroup ?? "—"],
                    ["Allergies", `${result.patient.allergies.length}`]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-navy-50 px-3 py-2">
                      <dt className="text-[10px] uppercase tracking-wide text-navy-400">
                        {label}
                      </dt>
                      <dd className="mt-0.5 truncate font-semibold capitalize text-navy-800">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <p className="mt-3 flex items-center gap-1.5 text-xs text-navy-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-600" />
                  Access until {formatDateTime(result.accessExpiresAt)}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Link to={`/app/patients/${result.patient.id}`}>
                    <Button size="sm">
                      Open patient file
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button size="sm" variant="secondary" onClick={reset}>
                    Scan another
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Card className="bg-navy-950 text-white">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300">
              <QrCode className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-base font-semibold">Access is temporary</h3>
            <p className="mt-1.5 text-sm text-navy-300">
              You now have the access window configured by the clinic. Viewing
              the file, records, and downloads are all attributed to your
              account.
            </p>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-navy-900">
                  Camera scanner
                </h2>
                <p className="mt-0.5 text-xs text-navy-500">
                  Point the camera at the patient's QR code.
                </p>
              </div>
              <Badge tone={cameraOn ? "cyan" : "slate"}>
                {cameraOn ? "Live" : "Idle"}
              </Badge>
            </div>

            <div className="relative mt-4 overflow-hidden rounded-2xl border border-navy-900/10 bg-navy-950">
              <video
                ref={videoRef}
                className="aspect-square w-full object-cover"
                muted
                playsInline
              />
              {!cameraOn ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-navy-950 text-center text-white">
                  <span className="grid h-14 w-14 place-items-center rounded-full bg-white/10 text-cyan-300">
                    <ScanLine className="h-7 w-7" />
                  </span>
                  <p className="max-w-xs text-sm text-navy-300">
                    Camera access is required to scan a MedVault identity card.
                  </p>
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 grid place-items-center"
                >
                  <div className="h-48 w-48 rounded-2xl border-2 border-cyan-300/80 shadow-[0_0_0_9999px_rgba(8,26,47,0.35)]" />
                </div>
              )}
            </div>

            {cameraError ? (
              <div className="mt-3">
                <Alert>{cameraError}</Alert>
              </div>
            ) : null}

            <div className="mt-4 flex gap-2">
              {cameraOn ? (
                <Button variant="secondary" onClick={stopCamera} className="flex-1">
                  <CameraOff className="h-4 w-4" />
                  Stop camera
                </Button>
              ) : (
                <Button onClick={() => setCameraOn(true)} className="flex-1">
                  <Camera className="h-4 w-4" />
                  Start camera
                </Button>
              )}
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-navy-400">
              Camera scanning needs a secure context (localhost or HTTPS). If the
              camera is unavailable, enter the code manually.
            </p>
          </Card>

          <Card>
            <div className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-50 text-cyan-700">
                <Keyboard className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-navy-900">
                  Manual code entry
                </h2>
                <p className="text-xs text-navy-500">
                  Fallback for damaged or digital cards.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <Field
                label="Card token"
                hint="The token printed under the QR code, starting with mvh1_"
              >
                <Input
                  value={manualToken}
                  onChange={(event) => setManualToken(event.target.value)}
                  placeholder="mvh1_..."
                  autoComplete="off"
                />
              </Field>
              {error ? <Alert>{error}</Alert> : null}
              <Button
                className="w-full"
                onClick={() => {
                  setError(null);
                  verify.mutate(manualToken.trim());
                }}
                loading={verify.isPending}
                disabled={manualToken.trim().length < 20}
              >
                Verify and grant access
              </Button>
            </div>

            <div className="mt-5 rounded-xl bg-navy-50 px-3.5 py-3 text-xs leading-relaxed text-navy-500">
              Access grants last for the clinic's configured window. Expired
              grants automatically disappear from your patient list unless a
              treatment relationship exists.
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
