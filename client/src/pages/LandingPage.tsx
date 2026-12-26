import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  FileLock2,
  Fingerprint,
  LockKeyhole,
  QrCode,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users
} from "lucide-react";
import { useSession } from "../hooks/useSession";
import type { UserRole } from "../types/api";

const QR_PATTERN = [
  "11111010111",
  "10001000101",
  "10101010101",
  "10001000111",
  "11111010101",
  "00000000100",
  "11011110111",
  "01000100001",
  "10111011101",
  "10001000101",
  "11111011111"
];

function DecorativeQr() {
  return (
    <div className="grid grid-cols-11 gap-[3px] rounded-xl bg-white p-3 shadow-inner">
      {QR_PATTERN.flatMap((row, rowIndex) =>
        row.split("").map((cell, cellIndex) => (
          <span
            key={`${rowIndex}-${cellIndex}`}
            className={
              cell === "1"
                ? "aspect-square rounded-[2px] bg-navy-950"
                : "aspect-square rounded-[2px] bg-navy-50"
            }
          />
        ))
      )}
    </div>
  );
}

const features = [
  {
    icon: QrCode,
    title: "Patient identity card",
    body: "Every patient receives a permanent medical ID and a secure, rotatable QR code. No passwords for patients to lose."
  },
  {
    icon: ScanLine,
    title: "Scan-to-access",
    body: "A doctor scans the card and receives a time-boxed access grant. Every scan is written to an immutable audit trail."
  },
  {
    icon: FileLock2,
    title: "Immutable records",
    body: "Drafts stay editable. Finalized records are hash-sealed and can only be extended with reasoned addenda."
  },
  {
    icon: CalendarDays,
    title: "Availability & bookings",
    body: "Weekly clinic hours, exceptions, and live slot generation keep double-booking out of the equation."
  },
  {
    icon: Stethoscope,
    title: "Reports & prescriptions",
    body: "Upload imaging and lab reports, prescribe structured medication plans, and download anything in one place."
  },
  {
    icon: Users,
    title: "Role-based by design",
    body: "Doctors work inside their granted relationships. Admins see finalized records only, read-only."
  }
] as const;

const steps = [
  {
    number: "01",
    title: "Register the patient",
    body: "Capture demographics, allergies, and a photo. MedVault issues the medical ID and QR card instantly."
  },
  {
    number: "02",
    title: "Scan at the point of care",
    body: "The doctor scans the card. Access is granted for a limited window and recorded with actor, time, and IP."
  },
  {
    number: "03",
    title: "Document and seal",
    body: "Draft the encounter, attach reports and prescriptions, then finalize. The record becomes tamper-evident."
  }
] as const;

export default function LandingPage() {
  const { session } = useSession();

  const workspaceLink =
    session?.user.role === "admin"
      ? "/admin/records"
      : session
        ? "/app"
        : "/login";

  const roleLabel = (role: UserRole) =>
    role === "admin" ? "Open admin" : "Open workspace";

  return (
    <div className="mx-auto max-w-6xl px-6">
      <section className="grid items-center gap-12 pb-20 pt-16 sm:pt-24 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28">
        <div>
          <span className="animate-rise inline-flex items-center gap-2 rounded-full border border-cyan-700/15 bg-cyan-50/70 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-800">
            <Sparkles className="h-3.5 w-3.5" />
            Clinical records, without the paper chase
          </span>

          <h1 className="animate-rise mt-7 text-4xl font-semibold leading-[1.05] tracking-tight text-navy-950 [animation-delay:60ms] sm:text-6xl">
            Every patient record.
            <br />
            <span className="bg-gradient-to-r from-cyan-600 to-navy-800 bg-clip-text text-transparent">
              One scan away.
            </span>
          </h1>

          <p className="animate-rise mt-6 max-w-xl text-lg leading-relaxed text-navy-600 [animation-delay:120ms]">
            MedVault gives every patient a secure identity card, gives doctors
            instant consented access, and seals every finalized record with a
            verifiable hash — so care moves fast without losing its integrity.
          </p>

          <div className="animate-rise mt-8 flex flex-wrap items-center gap-3 [animation-delay:180ms]">
            <Link
              to={workspaceLink}
              className="inline-flex items-center gap-2 rounded-full bg-navy-950 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_20px_50px_-24px_rgba(8,26,47,0.9)] transition hover:-translate-y-0.5 hover:bg-navy-900"
            >
              {session ? roleLabel(session.user.role) : "Sign in to MedVault"}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/#platform"
              className="inline-flex items-center gap-2 rounded-full border border-navy-900/15 bg-white/70 px-6 py-3.5 text-sm font-semibold text-navy-800 transition hover:bg-white"
            >
              Explore the platform
            </Link>
          </div>

          <dl className="animate-rise mt-10 grid max-w-lg grid-cols-3 gap-4 [animation-delay:240ms]">
            {[
              ["Hash-sealed", "finalized records"],
              ["30 min", "default access grant"],
              ["100%", "audited access"]
            ].map(([value, label]) => (
              <div key={label}>
                <dt className="text-lg font-semibold tracking-tight text-navy-950">
                  {value}
                </dt>
                <dd className="mt-0.5 text-xs text-navy-500">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="animate-rise relative [animation-delay:150ms]">
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-cyan-200/50 via-white to-navy-100/60 blur-2xl"
          />

          <div className="relative rounded-[2rem] border border-white/70 bg-white/85 p-6 shadow-[0_40px_100px_-50px_rgba(8,26,47,0.6)] backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-navy-400">
                MedVault patient card
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Active
              </span>
            </div>

            <div className="mt-5 flex items-center gap-4">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-cyan-100 to-navy-100 text-lg font-semibold text-navy-700">
                AM
              </div>
              <div>
                <p className="text-lg font-semibold tracking-tight text-navy-950">
                  Ananya Mehta
                </p>
                <p className="text-sm text-navy-500">MV-2026-000148 · O+</p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-[auto_1fr] items-center gap-5 rounded-2xl border border-navy-900/10 bg-navy-50/50 p-4">
              <div className="w-28">
                <DecorativeQr />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-navy-400">
                  Scan to request access
                </p>
                <p className="mt-2 text-sm leading-relaxed text-navy-600">
                  Grants the treating doctor a temporary, fully audited view of
                  this patient's clinical timeline.
                </p>
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-navy-700 shadow-sm">
                  <LockKeyhole className="h-3 w-3 text-cyan-600" />
                  Token hash stored, never the raw code
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[
                ["Allergies", "Penicillin"],
                ["Last visit", "12 Nov"],
                ["Records", "6 sealed"]
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-navy-900/8 bg-white px-2 py-2.5"
                >
                  <p className="text-[10px] uppercase tracking-wide text-navy-400">
                    {label}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-navy-800">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="platform" className="scroll-mt-28 pb-24">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">
            The platform
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">
            Clinical tooling that respects the record.
          </h2>
          <p className="mt-3 text-navy-600">
            Everything a modern outpatient practice needs, built around
            consent, provenance, and a timeline that cannot be quietly edited.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="group rounded-2xl border border-navy-900/10 bg-white p-6 shadow-[0_20px_60px_-50px_rgba(8,26,47,0.8)] transition hover:-translate-y-1 hover:border-cyan-600/30 hover:shadow-[0_30px_70px_-50px_rgba(8,26,47,0.7)]"
              >
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-cyan-50 text-cyan-700 transition group-hover:bg-navy-950 group-hover:text-cyan-300">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-base font-semibold tracking-tight text-navy-950">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-navy-600">
                  {feature.body}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="pb-24">
        <div className="rounded-[2rem] border border-navy-900/10 bg-white/70 p-8 sm:p-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">
                How it works
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-navy-950 sm:text-3xl">
                From greeting to sealed record
              </h2>
            </div>
            <p className="max-w-sm text-sm text-navy-500">
              The workflow follows the patient — not a filing cabinet.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <div key={step.number} className="relative">
                <span className="text-4xl font-semibold tracking-tight text-navy-100">
                  {step.number}
                </span>
                <h3 className="mt-2 text-base font-semibold text-navy-950">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-navy-600">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="security"
        className="relative scroll-mt-28 overflow-hidden rounded-[2rem] bg-navy-950 px-6 py-14 text-white sm:px-10"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-navy-400/20 blur-3xl"
        />

        <div className="relative grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Security model
            </span>
            <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl">
              Privacy is the architecture, not a setting.
            </h2>
            <p className="mt-4 max-w-xl text-navy-200">
              QR tokens are hashed at rest. Access grants expire. Finalized
              clinical records are protected from mutation at the database
              layer. Administrators never see drafts.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to={workspaceLink}
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-navy-950 transition hover:bg-cyan-50"
              >
                {session ? roleLabel(session.user.role) : "Sign in"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Doctor or admin login
              </Link>
            </div>
          </div>

          <ul className="space-y-3">
            {[
              {
                icon: Fingerprint,
                title: "Hashed QR credentials",
                body: "Only a SHA-256 hash of each token is persisted."
              },
              {
                icon: FileLock2,
                title: "Hash-chained records",
                body: "Each finalized record links to the previous one."
              },
              {
                icon: LockKeyhole,
                title: "Private file storage",
                body: "Reports and prescriptions are streamed through authorized routes only."
              }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.title}
                  className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cyan-400/15 text-cyan-200">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-navy-300">
                      {item.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
