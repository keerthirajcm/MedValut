import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  HeartPulse,
  ShieldCheck,
  UserPlus
} from "lucide-react";
import MedVaultLogo from "../components/MedVaultLogo";
import { Alert, Button, Field, Input } from "../components/ui";
import { authApi } from "../services/api";
import { roleHome, useSession } from "../hooks/useSession";
import { errorMessage } from "../utils/format";

interface FormState {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  confirmPassword: string;
}

const initialForm: FormState = {
  fullName: "",
  email: "",
  mobile: "",
  password: "",
  confirmPassword: ""
};

export default function RegisterPatientPage() {
  const { session, isLoading } = useSession();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(initialForm);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const register = useMutation({
    mutationFn: authApi.registerPatient,
    onSuccess: (result) => {
      // Registration does not start a session; the new patient signs in
      // through the normal role-checked login flow.
      navigate("/login", {
        replace: true,
        state: {
          registered: true,
          email: result.user.email,
          role: "patient" as const
        }
      });
    },
    onError: (mutationError) => setError(errorMessage(mutationError))
  });

  if (!isLoading && session) {
    return <Navigate to={roleHome(session.user.role)} replace />;
  }

  const setField = (key: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    register.mutate({
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      mobile: form.mobile.trim(),
      password: form.password,
      confirmPassword: form.confirmPassword
    });
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-6 py-12 lg:grid-cols-[0.9fr_1fr] lg:py-20">
      <div className="relative hidden overflow-hidden rounded-[2rem] bg-navy-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-cyan-400/25 blur-3xl"
        />
        <div className="relative">
          <MedVaultLogo
            theme="dark"
            size="lg"
            subtitle
            className="mb-8"
          />
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">
            <HeartPulse className="h-3.5 w-3.5" />
            Patient portal
          </span>
          <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight">
            Your records,
            <br />
            always in reach.
          </h1>
          <p className="mt-4 max-w-md text-navy-200">
            Create a MedVault patient account to view your finalized medical
            records, reports, and prescriptions. Clinical notes remain
            read-only.
          </p>
        </div>

        <div className="relative mt-12 space-y-3 text-sm text-navy-100">
          {[
            "A unique MedVault patient ID is issued at sign-up.",
            "Only finalized records are shown in your portal.",
            "Doctor and admin workspaces stay completely separate."
          ].map((item) => (
            <div
              key={item}
              className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3"
            >
              <ShieldCheck className="h-4 w-4 text-cyan-300" />
              {item}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col justify-center">
        <Link
          to="/login"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-navy-500 transition hover:text-navy-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to sign in
        </Link>

        <div className="mt-6 rounded-[2rem] border border-navy-900/10 bg-white p-7 shadow-[0_30px_80px_-55px_rgba(8,26,47,0.8)] sm:p-9">
          <MedVaultLogo size="md" subtitle />
          <h2 className="mt-6 text-2xl font-semibold tracking-tight text-navy-950">
            Create a patient account
          </h2>
          <p className="mt-1.5 text-sm text-navy-500">
            Your account is always created with patient access. Roles cannot be
            chosen from this form.
          </p>

          <form className="mt-6 space-y-4" onSubmit={submit}>
            {error ? <Alert>{error}</Alert> : null}

            <Field label="Full name" required>
              <Input
                value={form.fullName}
                onChange={(event) => setField("fullName", event.target.value)}
                autoComplete="name"
                placeholder="e.g. Ananya Mehta"
                required
              />
            </Field>

            <Field label="Email address" required>
              <Input
                type="email"
                value={form.email}
                onChange={(event) => setField("email", event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </Field>

            <Field label="Mobile number" required>
              <Input
                type="tel"
                value={form.mobile}
                onChange={(event) => setField("mobile", event.target.value)}
                autoComplete="tel"
                placeholder="+91 98765 43210"
                required
              />
            </Field>

            <Field
              label="Password"
              hint="At least 8 characters, including a letter and a number."
              required
            >
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={form.password}
                  onChange={(event) => setField("password", event.target.value)}
                  autoComplete="new-password"
                  className="pr-11"
                  minLength={8}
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

            <Field label="Confirm password" required>
              <Input
                type={showPassword ? "text" : "password"}
                value={form.confirmPassword}
                onChange={(event) =>
                  setField("confirmPassword", event.target.value)
                }
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={register.isPending}
            >
              <UserPlus className="h-4 w-4" />
              {register.isPending ? "Creating account…" : "Create patient account"}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-navy-500">
            Already registered?{" "}
            <Link
              to="/login"
              className="font-semibold text-cyan-800 underline-offset-2 hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
