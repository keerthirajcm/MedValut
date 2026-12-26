import { useId, type CSSProperties } from "react";
import { cn } from "../utils/format";

export type MedVaultLogoTheme = "light" | "dark";
export type MedVaultLogoSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface MedVaultLogoProps {
  /** "full" renders the symbol plus the MedVault wordmark, "symbol" renders the mark only. */
  variant?: "full" | "symbol";
  /** Use "light" on light backgrounds and "dark" on navy/dark backgrounds. */
  theme?: MedVaultLogoTheme;
  size?: MedVaultLogoSize | number;
  /** Show the optional brand line under the wordmark. */
  subtitle?: boolean | string;
  /** Hide the logo from assistive technology when it is purely decorative. */
  decorative?: boolean;
  className?: string;
  markClassName?: string;
  ariaLabel?: string;
}

const TAGLINE = "Your Health. Securely Connected.";

const fullMetrics = {
  xs: { mark: 26, text: 15, gap: 8, tagline: 8, taglineGap: 3 },
  sm: { mark: 32, text: 18, gap: 9, tagline: 9, taglineGap: 3 },
  md: { mark: 40, text: 22, gap: 11, tagline: 10, taglineGap: 4 },
  lg: { mark: 54, text: 30, gap: 14, tagline: 12, taglineGap: 5 },
  xl: { mark: 70, text: 40, gap: 18, tagline: 14, taglineGap: 6 }
} as const;

const symbolMetrics = {
  xs: 24,
  sm: 30,
  md: 40,
  lg: 56,
  xl: 76
} as const;

/**
 * The MedVault shield: a medical shield, an M whose centre becomes a heartbeat
 * trace, teal/cyan gradients, a navy core and a thin gold rim highlight.
 */
export function MedVaultMark({
  className,
  style
}: {
  className?: string;
  style?: CSSProperties;
}) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const shield = `${id}-shield`;
  const core = `${id}-core`;
  const pulse = `${id}-pulse`;
  const gold = `${id}-gold`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id={shield}
          x1="9"
          y1="4"
          x2="55"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#22D3BE" />
          <stop offset="0.52" stopColor="#4CC9F0" />
          <stop offset="1" stopColor="#22D3BE" />
        </linearGradient>
        <linearGradient
          id={core}
          x1="32"
          y1="8"
          x2="32"
          y2="58"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#13294B" />
          <stop offset="1" stopColor="#0A1837" />
        </linearGradient>
        <linearGradient
          id={pulse}
          x1="20"
          y1="24"
          x2="45"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#F5F9FF" />
          <stop offset="0.5" stopColor="#22D3BE" />
          <stop offset="1" stopColor="#4CC9F0" />
        </linearGradient>
        <linearGradient
          id={gold}
          x1="44"
          y1="12"
          x2="52"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFE09A" />
          <stop offset="1" stopColor="#FFC64F" />
        </linearGradient>
      </defs>

      <path
        d="M32 3.5c7.6 2.5 15.3 5 24 7.3v18.9c0 14.4-10.1 25.5-24 30.8C18.1 55.2 8 44.1 8 29.7V10.8c8.7-2.3 16.4-4.8 24-7.3Z"
        fill={`url(#${shield})`}
      />
      <path
        d="M32 8.4c6.2 2 12.5 4.1 19.4 5.9v15.4c0 11.7-8.1 20.7-19.4 25.2C20.7 50.4 12.6 41.4 12.6 29.7V14.3c6.9-1.8 13.2-3.9 19.4-5.9Z"
        fill={`url(#${core})`}
      />
      <path
        d="M32 8.4c6.2 2 12.5 4.1 19.4 5.9v15.4c0 11.7-8.1 20.7-19.4 25.2C20.7 50.4 12.6 41.4 12.6 29.7V14.3c6.9-1.8 13.2-3.9 19.4-5.9Z"
        stroke="url(#gold)"
        strokeWidth="0.9"
        strokeOpacity="0.72"
      />
      <path
        d="M20 44V24L28 34L30 29L32 40L34 29L36 34L44 24V44"
        stroke={`url(#${pulse})`}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="47.8" cy="16.2" r="2" fill={`url(#${gold})`} />
    </svg>
  );
}

export default function MedVaultLogo({
  variant = "full",
  theme = "light",
  size = "sm",
  subtitle = false,
  decorative = false,
  className,
  markClassName,
  ariaLabel = "MedVault"
}: MedVaultLogoProps) {
  const full =
    typeof size === "number"
      ? {
          mark: size,
          text: Math.max(12, Math.round(size * 0.56)),
          gap: Math.max(6, Math.round(size * 0.25)),
          tagline: Math.max(8, Math.round(size * 0.22)),
          taglineGap: 3
        }
      : fullMetrics[size];
  const symbolSize = typeof size === "number" ? size : symbolMetrics[size];
  const markSize = variant === "symbol" ? symbolSize : full.mark;
  const tagline = subtitle === true ? TAGLINE : subtitle || null;

  const accessibilityProps = decorative
    ? { "aria-hidden": true as const }
    : { role: "img" as const, "aria-label": ariaLabel };

  const mark = (
    <MedVaultMark
      className={cn(
        "shrink-0 transition-transform duration-300",
        markClassName
      )}
      style={{
        width: markSize,
        height: markSize,
        filter:
          theme === "dark"
            ? "drop-shadow(0 4px 14px rgba(34, 211, 190, 0.34))"
            : "drop-shadow(0 3px 10px rgba(34, 211, 190, 0.24))"
      }}
    />
  );

  if (variant === "symbol") {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center", className)}
        {...accessibilityProps}
      >
        {mark}
      </span>
    );
  }

  return (
    <span
      className={cn("inline-flex min-w-0 items-center", className)}
      style={{ gap: full.gap }}
      {...accessibilityProps}
    >
      {mark}
      <span className="min-w-0 leading-none">
        <span
          className={cn(
            "block whitespace-nowrap font-semibold tracking-[-0.025em]",
            theme === "dark" ? "text-brand-white" : "text-brand-navy"
          )}
          style={{ fontSize: full.text }}
        >
          Med
          <span
            className={cn(
              theme === "dark" ? "text-brand-cyan" : "text-teal-700"
            )}
          >
            Vault
          </span>
        </span>
        {tagline ? (
          <span
            className={cn(
              "mt-1 block whitespace-nowrap font-medium",
              theme === "dark" ? "text-navy-300" : "text-navy-500"
            )}
            style={{
              fontSize: full.tagline,
              marginTop: full.taglineGap,
              letterSpacing: "0.035em"
            }}
          >
            {tagline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
