import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import MedVaultLogo from "../components/MedVaultLogo";

interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-white text-navy-900">
      <div
        aria-hidden="true"
        className="bg-cyan-glow pointer-events-none absolute inset-x-0 -top-72 h-[42rem]"
      />

      <header className="relative z-10 px-4 pt-6 sm:px-6">
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-5xl items-center justify-between rounded-full border border-navy-900/10 bg-white/80 px-5 py-3 shadow-[0_18px_60px_-30px_rgba(8,26,47,0.45)] backdrop-blur-md"
        >
          <Link
            to="/"
            className="rounded-full transition duration-300 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2"
          >
            <MedVaultLogo size="sm" />
          </Link>

          <span className="rounded-full bg-navy-900/5 px-3 py-1 text-xs font-medium tracking-wide text-navy-700">
            Foundation
          </span>
        </nav>
      </header>

      <main className="relative z-10">{children}</main>

      <footer className="relative z-10 mx-auto mt-20 max-w-5xl px-6 pb-10 text-center text-sm text-navy-500">
        MedVault &middot; Digital healthcare platform
      </footer>
    </div>
  );
}
