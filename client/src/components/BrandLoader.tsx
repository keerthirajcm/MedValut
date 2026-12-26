import { Loader2 } from "lucide-react";
import { cn } from "../utils/format";
import MedVaultLogo, { type MedVaultLogoTheme } from "./MedVaultLogo";

export function BrandLoader({
  label = "Loading…",
  theme = "light",
  className
}: {
  label?: string;
  theme?: MedVaultLogoTheme;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-col items-center justify-center gap-4 text-center",
        className
      )}
    >
      <div className="relative">
        <span
          aria-hidden="true"
          className="absolute inset-x-2 inset-y-0 -z-10 rounded-full bg-cyan-400/20 blur-xl"
        />
        <MedVaultLogo variant="full" theme={theme} size="md" decorative />
      </div>
      <span className="inline-flex items-center gap-2 text-sm text-navy-500">
        <Loader2 className="h-4 w-4 animate-spin text-cyan-600" />
        {label}
      </span>
    </div>
  );
}
