import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Clock,
  FileLock2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanLine,
  ShieldCheck,
  Users,
  X
} from "lucide-react";
import BrandMark from "../components/BrandMark";
import { roleHome, useLogout, useSession } from "../hooks/useSession";
import type { UserRole } from "../types/api";
import { cn, initials } from "../utils/format";

const doctorNav = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/patients", label: "Patients", icon: Users },
  { to: "/app/scan", label: "Scan QR", icon: ScanLine },
  { to: "/app/appointments", label: "Appointments", icon: CalendarDays },
  { to: "/app/availability", label: "Availability", icon: Clock },
  { to: "/app/history", label: "Treatment history", icon: History }
] as const;

const adminNav = [
  { to: "/admin/records", label: "Finalized records", icon: FileLock2 }
] as const;

export default function DashboardLayout({ role }: { role: UserRole }) {
  const { session } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const nav = role === "admin" ? adminNav : doctorNav;

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSettled: () => {
        navigate("/login", { replace: true });
      }
    });
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <NavLink
          to={roleHome(role)}
          className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <BrandMark />
        </NavLink>
        <button
          type="button"
          className="grid h-8 w-8 place-items-center rounded-full text-navy-400 hover:bg-white/5 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mx-4 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300/80">
          {role === "admin" ? "Administration" : "Clinical workspace"}
        </p>
        <p className="mt-1 truncate text-sm font-semibold text-white">
          {session?.user.name ?? "MedVault"}
        </p>
        <p className="truncate text-xs text-navy-300">
          {session?.user.role === "doctor"
            ? session.doctor?.specialization
            : session?.user.email}
        </p>
      </div>

      <nav className="mt-5 flex-1 space-y-1 px-3" aria-label="Workspace">
        {nav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? item.end : false}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                  isActive
                    ? "bg-white text-navy-950 shadow-sm"
                    : "text-navy-200 hover:bg-white/5 hover:text-white"
                )
              }
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-white/10 p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-3 py-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-cyan-400/15 text-xs font-semibold text-cyan-200">
            {initials(session?.user.name ?? "MV")}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-white">
              {session?.user.email}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-navy-400">
              {session?.user.role}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={logout.isPending}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-navy-200 transition hover:bg-white/5 hover:text-white disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" />
          {logout.isPending ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-navy-50/60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-navy-950 lg:block">
        {sidebar}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative h-full w-72 max-w-[85%] bg-navy-950 shadow-2xl">
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-navy-900/10 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-full border border-navy-900/10 text-navy-700 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden items-center gap-2 text-xs font-medium text-navy-500 sm:flex">
              <ShieldCheck className="h-4 w-4 text-cyan-600" />
              {role === "admin"
                ? "Read-only integrity view"
                : "Every access is audited"}
            </div>
          </div>
          <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">
            {role === "admin" ? "Admin" : "Doctor"}
          </span>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
