import { useState, type FormEvent } from "react";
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
import BrandMark from "../components/BrandMark";
import { Alert, Button, Field, Input } from "../components/ui";
import { roleHome, useLogin, useSession } from "../hooks/useSession";
import type { UserRole } from "../types/api";
import { errorMessage } from "../utils/format";

interface LocationState {
  from?: string;
}

export default function LoginPage() {
  const { session, isLoading } = useSession();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();

  const [role, setRole] = useState<UserRole>("doctor");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isLoading && session) {
    return <Navigate to={roleHome(session.user.role)} replace />;
  }

  const from = (location.state as LocationState | null)?.from;
  const workspacePrefix =
    role === "admin" ? "/admin" : role === "patient" ? "/portal" : "/app";
  const isValidFrom = from && from.startsWith(workspacePrefix);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    login.mutate(
      { email: email.trim(), password, role },
      {
        onSuccess: (result) => {
          const destination = isValidFrom
            ? (from as string)
            : roleHome(result.user.role);
          navigate(destination, { replace: true });
        },
        onError: (mutationError) => {
          setError(errorMessage(mutationError));
        }
      }
    );
  };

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
              text: "Time-boxed access grants after every scan"
            },
            {
              icon: LockKeyhole,
              text: "Private reports streamed through authorized routes"
            },
            {
              icon: ShieldCheck,
              text: "Finalized records protected at the database layer"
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
          <BrandMark />
          <h2 className="mt-6 text-2xl font-semibold tracking-tight text-navy-950">
            Sign in to your workspace
          </h2>
          <p className="mt-1.5 text-sm text-navy-500">
            Choose your role — credentials are checked against that role.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-2 rounded-full bg-navy-50 p-1">
            {(
              [
                { id: "doctor", label: "Doctor", icon: Stethoscope },
                { id: "patient", label: "Patient", icon: HeartPulse },
                { id: "admin", label: "Admin", icon: ShieldCheck }
              ] as const
            ).map((option) => {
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

          <form className="mt-6 space-y-4" onSubmit={submit}>
            {error ? <Alert>{error}</Alert> : null}

            <Field label="Email address" required>
              <Input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={
                  role === "admin"
                    ? "admin@medvault.local"
                    : role === "patient"
                      ? "you@example.com"
                      : "doctor@medvault.local"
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
              {login.isPending ? "Signing in…" : `Continue as ${role}`}
            </Button>
          </form>

          <div className="mt-5 rounded-xl bg-navy-50 px-3.5 py-3 text-xs leading-relaxed text-navy-500">
            <p>
              Doctor and admin accounts are provisioned by the operator with{" "}
              <code className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-navy-700">
                npm run seed
              </code>
              .
            </p>
            <p className="mt-2">
              New patients can{" "}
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
