import { Link, Outlet } from "react-router-dom";
import { LogIn, ShieldCheck } from "lucide-react";
import MedVaultLogo from "../components/MedVaultLogo";
import { roleHome, useSession } from "../hooks/useSession";

export default function PublicLayout() {
  const { session } = useSession();

  return (
    <div className="relative min-h-screen overflow-hidden bg-white text-navy-900">
      <div
        aria-hidden="true"
        className="bg-cyan-glow pointer-events-none absolute inset-x-0 -top-72 h-[42rem]"
      />

      <header className="relative z-10 px-4 pt-6 sm:px-6">
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-6xl items-center justify-between rounded-full border border-navy-900/10 bg-white/80 px-5 py-3 shadow-[0_18px_60px_-30px_rgba(8,26,47,0.45)] backdrop-blur-md"
        >
          <Link
            to="/"
            className="rounded-full transition duration-300 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2"
          >
            <MedVaultLogo size="sm" />
          </Link>

          <div className="flex items-center gap-2 text-sm">
            <Link
              to="/#platform"
              className="hidden rounded-full px-3 py-2 font-medium text-navy-600 transition hover:bg-navy-900/5 hover:text-navy-950 sm:inline-flex"
            >
              Platform
            </Link>
            <Link
              to="/#security"
              className="hidden rounded-full px-3 py-2 font-medium text-navy-600 transition hover:bg-navy-900/5 hover:text-navy-950 sm:inline-flex"
            >
              Security
            </Link>
            {session ? (
              <Link
                to={roleHome(session.user.role)}
                className="inline-flex items-center gap-2 rounded-full bg-navy-950 px-4 py-2 font-semibold text-white transition hover:bg-navy-900"
              >
                <ShieldCheck className="h-4 w-4" />
                Open workspace
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-full bg-navy-950 px-4 py-2 font-semibold text-white transition hover:bg-navy-900"
              >
                <LogIn className="h-4 w-4" />
                Sign in
              </Link>
            )}
          </div>
        </nav>
      </header>

      <main className="relative z-10">
        <Outlet />
      </main>

      <footer className="relative z-10 mx-auto mt-20 max-w-6xl border-t border-navy-900/10 px-6 py-8">
        <div className="flex flex-col items-center justify-between gap-3 text-sm text-navy-500 sm:flex-row">
          <span>MedVault · QR-based clinical records platform</span>
          <span className="text-xs">
            Built for doctors, designed around patient privacy.
          </span>
        </div>
      </footer>
    </div>
  );
}
