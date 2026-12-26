import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useSession, roleHome } from "../hooks/useSession";
import type { UserRole } from "../types/api";
import { BrandLoader } from "./BrandLoader";

export function RequireAuth({
  role,
  children
}: {
  role: UserRole;
  children: ReactNode;
}) {
  const { session, isLoading } = useSession();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-navy-50">
        <BrandLoader label="Checking your session…" />
      </div>
    );
  }

  if (!session) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (session.user.role !== role) {
    return <Navigate to={roleHome(session.user.role)} replace />;
  }

  return <>{children}</>;
}
