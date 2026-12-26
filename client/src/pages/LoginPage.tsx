import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Fingerprint,
  HeartPulse,
  LockKeyhole,
  ShieldCheck,
  Stethoscope
} from "lucide-react";
import {
  startAuthentication,
  startRegistration,
  type RegistrationResponseJSON
} from "@simplewebauthn/browser";
import MedVaultLogo from "../components/MedVaultLogo";
import { Alert, Button, Field, Input } from "../components/ui";
import { roleHome, useLogin, useSession } from "../hooks/useSession";
import { authApi, webauthnApi } from "../services/api";
import type { UserRole } from "../types/api";
import { errorMessage } from "../utils/format";

function passkeyError(error: unknown, action: "sign-in" | "registration"): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return action === "registration"
      ? "Passkey registration was cancelled or timed out. A passkey is required to finish sign-in."
      : "Passkey verification was cancelled or timed out. Access was not granted. Try again or start over.";
  }

  if (error instanceof DOMException && error.name === "SecurityError") {
    return "Passkeys require a secure origin (HTTPS or localhost).";
  }

  return errorMessage(error);
}

interface LocationState {
  from?: string;
  registered?: boolean;
  email?: string;
  role?: UserRole;
}

type LoginStage = "password" | "password_change" | "passkey" | "enroll";

function formatExpiry(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  });
}

export default function LoginPage() {
  const { session, isLoading } = useSession();
  const login = useLogin();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as LocationState | null;

  const [role, setRole] = useState<UserRole>(locationState?.role ?? "doctor");
  const [email, setEmail] = useState(locationState?.email ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [stage, setStage] = useState<LoginStage>("password");
  const [enrollmentRequired, setEnrollmentRequired] = useState(false);
  const [preAuthExpiresAt, setPreAuthExpiresAt] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changeBusy, setChangeBusy] = useState(false);
  const justRegistered = Boolean(locationState?.registered);
  const passkeySupported =
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator.credentials?.create === "function" &&
    typeof navigator.credentials?.get === "function";

  if (!isLoading && session) {
    return <Navigate to={roleHome(session.user.role)} replace />;
  }

  const from = location.state as LocationState | null;
  const selectedFrom = from?.from;
  const workspacePrefix =
    role === "admin" ? "/admin" : role === "patient" ? "/portal" : "/app";
  const isValidFrom =
    selectedFrom && selectedFrom.startsWith(workspacePrefix)
      ? selectedFrom
      : null;

  const resetToPassword = () => {
    setStage("password");
    setEnrollmentRequired(false);
    setPreAuthExpiresAt(null);
    setPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
    setNotice(null);
  };

  const startOver = async () => {
    setPasskeyBusy(true);

    try {
      await authApi.cancelPendingLogin();
    } catch {
      // The local state is reset even if the cookie was already expired.
    } finally {
      resetToPassword();
      setPasskeyBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    login.mutate(
      { email: email.trim(), password, role },
      {
        onSuccess: (result) => {
          if ("user" in result) {
            navigate(isValidFrom ?? roleHome(result.user.role), {
              replace: true
            });
            return;
          }

          // Staff accounts are only password-verified at this point. No session
          // exists until the required first-login change and passkey ceremony
          // have both succeeded.
          setPassword("");
          if (result.passwordChangeRequired) {
            setStage("password_change");
            setNewPassword("");
            setConfirmPassword("");
          } else {
            setStage(result.enrollmentRequired ? "enroll" : "passkey");
            setEnrollmentRequired(result.enrollmentRequired);
          }
          setPreAuthExpiresAt(result.preAuthExpiresAt);
        },
        onError: (mutationError) => {
          setError(errorMessage(mutationError));
        }
      }
    );
  };

  const submitPasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setChangeBusy(true);
    try {
      const result = await authApi.completePasswordChange({
        newPassword,
        confirmPassword
      });
      setNewPassword("");
      setConfirmPassword("");
      setEnrollmentRequired(result.enrollmentRequired);
      setPreAuthExpiresAt(result.preAuthExpiresAt);
      setStage(result.enrollmentRequired ? "enroll" : "passkey");
      setNotice("Password updated. Complete the passkey step to open your workspace.");
    } catch (changeFailure) {
      setError(errorMessage(changeFailure));
    } finally {
      setChangeBusy(false);
    }
  };

  const authenticateWithPasskey = async (): Promise<boolean> => {
    setError(null);

    try {
      const { options, challengeId } = await webauthnApi.passkeyOptions();
      const response = await startAuthentication({ optionsJSON: options });
      const result = await webauthnApi.passkeyVerify({ challengeId, response });

      queryClient.setQueryData(["session"], result);
      navigate(isValidFrom ?? roleHome(result.user.role), { replace: true });
      return true;
    } catch (passkeyFailure) {
      const cancelled =
        passkeyFailure instanceof DOMException &&
        passkeyFailure.name === "NotAllowedError";

      setError(passkeyError(passkeyFailure, "sign-in"));

      // A cancel leaves the pre-auth transaction usable for a retry. Any other
      // failure (bad assertion, expired transaction, consumed transaction) means
      // the attempt can no longer be completed, so return to the password step
      // instead of offering a retry that cannot succeed.
      if (!cancelled) {
        setStage("password");
        setEnrollmentRequired(false);
        setPreAuthExpiresAt(null);
      }

      return false;
    }
  };

  const runPasskey = async () => {
    setPasskeyBusy(true);

    try {
      await authenticateWithPasskey();
    } finally {
      setPasskeyBusy(false);
    }
  };

  const enrolPasskey = async () => {
    setPasskeyBusy(true);
    setError(null);
    setNotice(null);

    try {
      const { options } = await webauthnApi.enrollmentOptions();
      const response = (await startRegistration({
        optionsJSON: options
      })) as RegistrationResponseJSON;
      const friendlyName =
        window.prompt(
          "Name this device (optional, e.g. Office laptop)",
          ""
        ) ?? undefined;

      const result = await webauthnApi.enrollmentVerify({
        response,
        friendlyName
      });

      setEnrollmentRequired(false);
      setPreAuthExpiresAt(result.preAuthExpiresAt);
      setStage("passkey");
      setNotice(
        "Passkey registered. Verify with the passkey you just created to finish signing in."
      );
      await authenticateWithPasskey();
    } catch (passkeyFailure) {
      const cancelled =
        passkeyFailure instanceof DOMException &&
        passkeyFailure.name === "NotAllowedError";

      setError(passkeyError(passkeyFailure, "registration"));

      if (!cancelled) {
        setStage("password");
        setEnrollmentRequired(false);
        setPreAuthExpiresAt(null);
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  const expiryLabel = formatExpiry(preAuthExpiresAt);
  const identifierLabel = role === "doctor" ? "Doctor ID or email" : "Email address";
  const roleOptions = [
    { id: "doctor", label: "Doctor", icon: Stethoscope },
    { id: "patient", label: "Patient", icon: HeartPulse },
    { id: "admin", label: "Admin", icon: ShieldCheck }
  ] as const;

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 lg:grid-cols-[1fr_0.9fr] lg:py-20">
      <div className="relative hidden overflow-hidden rounded-[2rem] bg-navy-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-cyan-400/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-16 h-80 w-80 rounded-full bg-navy-500/40 blur-3xl"
        />

        <div className="relative">
          <MedVaultLogo
            theme="dark"
            size="lg"
            subtitle
            className="mb-8"
          />
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Secure clinical access
          </span>
          <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight">
            The record room,
            <br />
            reduced to a scan.
          </h1>
          <p className="mt-4 max-w-md text-navy-200">
            Sign in to register patients, scan identity cards, document
            encounters, and publish sealed medical records.
          </p>
        </div>

        <div className="relative mt-12 space-y-3">
          {[
            {
              icon: Fingerprint,
              text: "Password plus passkey for every staff sign-in"
            },
            {
              icon: LockKeyhole,
              text: "Time-boxed access grants after every scan"
            },
            {
              icon: ShieldCheck,
              text: "Private reports streamed through authorized routes"
            }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.text}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-navy-100"
              >
                <Icon className="h-4 w-4 text-cyan-300" />
                {item.text}
              </div>
            );
          })}
        </div>

        <p className="relative mt-12 text-xs text-navy-400">
          MedVault · Access is logged with actor, time, and network origin.
        </p>
      </div>

      <div className="flex flex-col justify-center">
        <Link
          to="/"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-navy-500 transition hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to home
        </Link>

        <div className="mt-6 rounded-[2rem] border border-navy-900/10 bg-white p-7 shadow-[0_30px_80px_-55px_rgba(8,26,47,0.8)] sm:p-9">
          <MedVaultLogo size="md" subtitle />
          <h2 className="mt-6 text-2xl font-semibold tracking-tight text-navy-950">
            {stage === "password"
              ? "Sign in to your workspace"
              : stage === "password_change"
                ? "Set a new password"
                : "Confirm your identity"}
          </h2>
          <p className="mt-1.5 text-sm text-navy-500">
            {stage === "password"
              ? "Choose your role — credentials are checked against that role."
              : stage === "password_change"
                ? "Your temporary password is valid for 24 hours. Choose a permanent password before any workspace data is shown."
                : "Doctor and admin accounts require a password and a registered passkey."}
          </p>

          {stage === "password" ? (
            <div className="mt-6 grid grid-cols-3 gap-2 rounded-full bg-navy-50 p-1">
              {roleOptions.map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setRole(option.id)}
                    className={
                      role === option.id
                        ? "flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-sm"
                        : "flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-navy-500 transition hover:text-navy-800"
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl bg-navy-50 px-3.5 py-3 text-xs text-navy-600">
              <ShieldCheck className="h-4 w-4 text-cyan-700" />
              <span className="font-semibold capitalize">{role}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{email.trim()}</span>
            </div>
          )}

          {stage === "password" ? (
            <form className="mt-6 space-y-4" onSubmit={submit}>
              {justRegistered ? (
                <Alert tone="green">
                  Your patient account is ready. Sign in with your email and
                  password to open your portal.
                </Alert>
              ) : null}
              {error ? <Alert>{error}</Alert> : null}

              <Field label={identifierLabel} required>
                <Input
                  type={role === "doctor" ? "text" : "email"}
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={
                    role === "admin"
                      ? "admin@medvault.local"
                      : role === "patient"
                        ? "you@example.com"
                        : "MV-DOC-0001 or doctor@medvault.local"
                  }
                  required
                />
              </Field>

              <Field label="Password" required>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="••••••••"
                    className="pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 grid w-11 place-items-center text-navy-400 transition hover:text-navy-700"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </Field>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={login.isPending}
              >
                {login.isPending ? "Verifying password…" : `Sign in as ${role}`}
              </Button>
            </form>
          ) : stage === "password_change" ? (
            <form
              className="mt-6 space-y-4"
              onSubmit={(event) => void submitPasswordChange(event)}
            >
              <Alert tone="amber" title="First login">
                Enter a permanent password of at least 8 characters with a
                letter and a number. No patient information is available until
                this step and passkey enrollment are complete.
              </Alert>
              {error ? <Alert>{error}</Alert> : null}
              <Field label="New password" required>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
              </Field>
              <Field label="Confirm new password" required>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                />
              </Field>
              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={changeBusy}
              >
                Update password and continue
              </Button>
              <button
                type="button"
                onClick={() => void startOver()}
                disabled={changeBusy}
                className="mx-auto block text-xs font-semibold text-cyan-800 underline-offset-2 hover:underline disabled:opacity-50"
              >
                Start over / use a different account
              </button>
            </form>
          ) : (
            <div className="mt-6 space-y-4">
              {enrollmentRequired ? (
                <Alert tone="amber">
                  No passkey is registered for this account yet. Register your
                  device passkey now — it is required before the dashboard can
                  open.
                </Alert>
              ) : (
                <Alert tone="green">
                  Password verified. Complete your biometric/passkey
                  verification to continue.
                </Alert>
              )}

              {notice ? <Alert tone="green">{notice}</Alert> : null}
              {error ? <Alert>{error}</Alert> : null}

              {!passkeySupported ? (
                <Alert tone="amber">
                  This browser does not support WebAuthn passkeys. Staff
                  sign-in requires a compatible device, browser, or security
                  key. No dashboard data is available without it.
                </Alert>
              ) : null}

              <Button
                type="button"
                size="lg"
                className="w-full"
                loading={passkeyBusy}
                disabled={!passkeySupported}
                onClick={() =>
                  void (enrollmentRequired ? enrolPasskey() : runPasskey())
                }
              >
                <Fingerprint className="h-4 w-4" />
                {enrollmentRequired
                  ? "Register a passkey"
                  : "Authenticate with passkey"}
              </Button>

              <p className="text-center text-[11px] leading-relaxed text-navy-400">
                Passkeys use your device&apos;s built-in authenticator, such as
                Windows Hello, Touch ID, Face ID, Android biometrics, or a
                device PIN. Your biometric data never leaves your device; only a
                public key is stored. Not every device offers every method.
              </p>

              {expiryLabel ? (
                <p className="text-center text-[11px] text-navy-400">
                  This verification step expires at {expiryLabel}. After that,
                  enter your password again.
                </p>
              ) : null}

              <button
                type="button"
                onClick={() => void startOver()}
                disabled={passkeyBusy}
                className="mx-auto block text-xs font-semibold text-cyan-800 underline-offset-2 hover:underline disabled:opacity-50"
              >
                Start over / use a different account
              </button>
            </div>
          )}

          <div className="mt-5 rounded-xl bg-navy-50 px-3.5 py-3 text-xs leading-relaxed text-navy-500">
            <p>
              Clinicians can{" "}
              <Link
                to="/doctor-apply"
                className="font-semibold text-cyan-800 underline-offset-2 hover:underline"
              >
                apply for registration
              </Link>
              . A permanent Doctor ID is assigned only after admin approval and
              is then used for sign-in. Admins are provisioned by the operator.
            </p>
            <p className="mt-2">
              Already applied?{" "}
              <Link
                to="/doctor-application/status"
                className="font-semibold text-cyan-800 underline-offset-2 hover:underline"
              >
                Track your application
              </Link>
              . New patients can{" "}
              <Link
                to="/register"
                className="font-semibold text-cyan-800 underline-offset-2 hover:underline"
              >
                create an account
              </Link>{" "}
              with their medical ID.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
