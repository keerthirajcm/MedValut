import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileLock2,
  FileText,
  History,
  IdCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  QrCode,
  ScanLine,
  Settings,
  UserPlus,
  UserRound,
  Users,
  X
} from "lucide-react";
import MedVaultLogo from "../components/MedVaultLogo";
import { doctorApplicationApi } from "../services/api";
import { roleHome, useLogout, useSession } from "../hooks/useSession";
import type { UserRole } from "../types/api";
import { cn, initials } from "../utils/format";

const doctorNav = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/patients", label: "Patients", icon: Users },
  { to: "/app/patients/new", label: "Register patient", icon: UserPlus },
  { to: "/app/scan", label: "QR scanner", icon: ScanLine },
  { to: "/app/appointments", label: "Appointments", icon: CalendarDays },
  { to: "/app/availability", label: "Availability", icon: Clock },
  { to: "/app/history", label: "Treatment history", icon: History },
  { to: "/app/profile", label: "Profile", icon: UserRound }
] as const;

const patientNav = [
  { to: "/portal", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/portal/profile", label: "My profile", icon: UserRound },
  { to: "/portal/records", label: "Medical records", icon: FileLock2 },
  { to: "/portal/reports", label: "Reports", icon: FileText },
  { to: "/portal/prescriptions", label: "Prescriptions", icon: Pill },
  { to: "/portal/appointments", label: "Appointments", icon: CalendarDays },
  { to: "/portal/card", label: "Identity card", icon: IdCard },
  { to: "/portal/settings", label: "Settings", icon: Settings }
] as const;

const adminNav = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/applications", label: "Applications", icon: FileText },
  { to: "/admin/doctors", label: "Doctor management", icon: Users },
  { to: "/admin/patients", label: "Patient management", icon: UserRound },
  { to: "/admin/records", label: "Medical records", icon: FileLock2 },
  { to: "/admin/reports", label: "Reports", icon: FileText },
  { to: "/admin/qr", label: "QR management", icon: QrCode },
  { to: "/admin/appointments", label: "Appointments", icon: CalendarDays },
  { to: "/admin/audit-logs", label: "Audit logs", icon: Activity },
  { to: "/admin/settings", label: "Settings", icon: Settings }
] as const;

export default function DashboardLayout({ role }: { role: UserRole }) {
  const { session } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const applicationStats = useQuery({
    queryKey: ["admin", "doctor-applications", "nav-count"],
    queryFn: () => doctorApplicationApi.list({ page: 1, pageSize: 1 }),
    enabled: role === "admin",
    refetchInterval: 60_000
  });
  const pendingApplications =
    (applicationStats.data as any)?.stats?.pending ?? 0;

  const nav =
    role === "admin" ? adminNav : role === "patient" ? patientNav : doctorNav;
  const workspaceLabel =
    role === "admin"
      ? "Administration"
      : role === "patient"
        ? "Patient portal"
        : "Clinical workspace";

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSettled: () => {
        navigate("/login", { replace: true });
      }
    });
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex items-center justify-between px-5 py-5",
          collapsed && "lg:justify-center lg:px-3"
        )}
      >
        <NavLink
          to={roleHome(role)}
          aria-label="MedVault home"
          className="rounded-full transition duration-300 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <span className={collapsed ? "hidden" : "hidden lg:inline-flex"}>
            <MedVaultLogo theme="dark" size="md" />
          </span>
          <span className={collapsed ? "inline-flex" : "inline-flex lg:hidden"}>
            <MedVaultLogo variant="symbol" theme="dark" size="md" />
          </span>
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

      <div
        className={cn(
          "mx-4 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-3",
          collapsed && "lg:hidden"
        )}
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300/80">
          {workspaceLabel}
        </p>
        <p className="mt-1 truncate text-sm font-semibold text-white">
          {session?.user.name ?? "MedVault"}
        </p>
        <p className="truncate text-xs text-navy-300">
          {session?.user.role === "doctor"
            ? session.doctor?.specialization
            : session?.patient?.patientCode ?? session?.user.email}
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
              aria-label={item.label}
              title={item.label}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                  collapsed && "lg:justify-center lg:gap-0 lg:px-3",
                  isActive
                    ? "bg-white text-navy-950 shadow-sm"
                    : "text-navy-200 hover:bg-white/5 hover:text-white"
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className={cn(collapsed && "lg:hidden")}>{item.label}</span>
              {role === "admin" && item.to === "/admin/applications" && pendingApplications > 0 ? (
                <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-cyan-400 px-1.5 text-[10px] font-bold text-navy-950">
                  {pendingApplications}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-white/10 p-3">
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-xl px-3 py-2",
            collapsed && "lg:justify-center lg:px-0"
          )}
        >
          <span className="grid h-8 w-8 place-items-center rounded-full bg-cyan-400/15 text-xs font-semibold text-cyan-200">
            {initials(session?.user.name ?? "MV")}
          </span>
          <div className={cn("min-w-0", collapsed && "lg:hidden")}>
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
          onClick={() => setCollapsed((value) => !value)}
          className={cn(
            "hidden w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-navy-300 transition hover:bg-white/5 hover:text-white lg:flex",
            collapsed && "lg:justify-center lg:gap-0 lg:px-3"
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
          <span className={cn(collapsed && "lg:hidden")}>
            {collapsed ? "Expand" : "Collapse"}
          </span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          disabled={logout.isPending}
          aria-label={logout.isPending ? "Signing out" : "Sign out"}
          className={cn(
            "flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-navy-200 transition hover:bg-white/5 hover:text-white disabled:opacity-60",
            collapsed && "lg:justify-center lg:gap-0 lg:px-3"
          )}
        >
          <LogOut className="h-4 w-4" />
          <span className={cn(collapsed && "lg:hidden")}>
            {logout.isPending ? "Signing out…" : "Sign out"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-navy-50/60">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden bg-navy-950 transition-[width] duration-300 lg:block",
          collapsed ? "w-20" : "w-64"
        )}
      >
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

      <div
        className={cn(
          "transition-[padding] duration-300",
          collapsed ? "lg:pl-20" : "lg:pl-64"
        )}
      >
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
            <NavLink
              to={roleHome(role)}
              aria-label="MedVault home"
              className="rounded-full transition duration-300 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 lg:hidden"
            >
              <span className="inline-flex sm:hidden">
                <MedVaultLogo variant="symbol" size="sm" />
              </span>
              <span className="hidden sm:inline-flex">
                <MedVaultLogo size="sm" />
              </span>
            </NavLink>
            <div className="hidden text-xs font-medium text-navy-500 sm:flex">
              {role === "admin"
                ? "Read-only integrity view"
                : role === "patient"
                  ? "Your finalized records only"
                  : "Every access is audited"}
            </div>
          </div>
          <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold capitalize text-cyan-800">
            {role}
          </span>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
