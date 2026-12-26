import { forwardRef } from "react";
import { MedVaultMark } from "./MedVaultLogo";
import { cn } from "../utils/format";

export interface HealthCardProps {
  fullName: string;
  patientCode: string;
  bloodGroup?: string | null;
  qrImage: string;
  /** Optional label shown on the right of the header. Omit for real patient cards. */
  headerLabel?: string;
  className?: string;
}

function displayValue(value?: string | null): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : "Not available";
}

/**
 * Shared MedVault patient identity card used by the patient portal, the doctor
 * portal and the admin portal.
 *
 * Sizing note: every internal dimension is expressed in container query width
 * units (`cqw`), so the whole card scales proportionally with the space its
 * parent gives it. This is what prevents the old bug where viewport-relative
 * fonts and a fixed-aspect box caused the QR, name and footer to collide when
 * the card was placed in a narrow column.
 */
export const HealthCard = forwardRef<HTMLDivElement, HealthCardProps>(
  function HealthCard(
    {
      fullName,
      patientCode,
      bloodGroup,
      qrImage,
      headerLabel = "Patient ID Card",
      className
    },
    ref
  ) {
    const name = displayValue(fullName);
    const healthId = displayValue(patientCode);
    const nameScale =
      name.length > 46 ? 0.72 : name.length > 34 ? 0.82 : name.length > 24 ? 0.92 : 1;

    return (
      <div
        className={cn("w-full", className)}
        style={{
          containerType: "inline-size",
          maxWidth: 720,
          minWidth: 0
        }}
      >
        <div
          ref={ref}
          role="group"
          data-part="card"
          aria-label={`MedVault identity card for ${name}, patient ID ${healthId}`}
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: "1.65 / 1",
            boxSizing: "border-box",
            padding: "3.4cqw 4.6cqw 3cqw",
            borderRadius: "3.6cqw",
            color: "#ffffff",
            fontFamily:
              '"Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif',
            background:
              "linear-gradient(165deg, #0A1837 0%, #08152E 45%, #071226 100%)",
            boxShadow: "0 24px 60px -20px rgba(3, 12, 28, 0.65)",
            overflow: "hidden",
            display: "grid",
            gridTemplateRows: "auto auto minmax(0, 1fr) auto",
            rowGap: "2cqw"
          }}
        >
          {/* Subtle brand glow (decorative only, never affects layout). */}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(ellipse 60% 50% at 15% 20%, rgba(34, 211, 190, 0.16) 0%, transparent 70%), radial-gradient(ellipse 40% 40% at 85% 75%, rgba(76, 201, 240, 0.12) 0%, transparent 70%)",
              pointerEvents: "none"
            }}
          />

          {/* Header: shield + wordmark on the left, card label on the right. */}
          <div
            data-part="header"
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "2.4cqw",
              minWidth: 0
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "1.8cqw",
                minWidth: 0
              }}
            >
              <MedVaultMark
                style={{
                  width: "5.6cqw",
                  height: "5.6cqw",
                  flexShrink: 0,
                  filter:
                    "drop-shadow(0 0.4cqw 1.4cqw rgba(34, 211, 190, 0.34))"
                }}
              />
              <span
                style={{
                  fontSize: "clamp(10px, 3.2cqw, 22px)",
                  fontWeight: 600,
                  lineHeight: 1,
                  letterSpacing: "-0.02em",
                  whiteSpace: "nowrap"
                }}
              >
                <span style={{ color: "#F5F9FF" }}>Med</span>
                <span style={{ color: "#4CC9F0" }}>Vault</span>
              </span>
            </div>
            <span
              style={{
                fontSize: "clamp(8px, 1.85cqw, 14px)",
                fontWeight: 500,
                letterSpacing: "0.01em",
                color: "#9fb2c9",
                whiteSpace: "nowrap",
                textAlign: "right"
              }}
            >
              {headerLabel}
            </span>
          </div>

          {/* Gold divider. */}
          <div
            aria-hidden="true"
            style={{
              position: "relative",
              height: "max(1px, 0.35cqw)",
              borderRadius: 2,
              background:
                "linear-gradient(90deg, #FFC64F 0%, #FFE09A 35%, #FFC64F 100%)"
            }}
          />

          {/* Body: details on the left, dedicated QR column on the right. */}
          <div
            style={{
              position: "relative",
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) auto",
              columnGap: "3.4cqw",
              alignItems: "stretch",
              minHeight: 0
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: "1.2cqw",
                minWidth: 0
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={labelStyle}>Name</div>
                <div
                  data-part="name"
                  style={{
                    ...nameStyle,
                    fontSize: `calc(${nameStyle.fontSize} * ${nameScale})`
                  }}
                  title={name}
                >
                  {name}
                </div>
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={labelStyle}>Health ID</div>
                <div data-part="health-id" style={idValueStyle} title={healthId}>
                  {healthId}
                </div>
              </div>

              <div style={{ minWidth: 0 }}>
                <div style={labelStyle}>Blood group</div>
                <div data-part="blood-group" style={bloodValueStyle}>
                  {displayValue(bloodGroup)}
                </div>
              </div>
            </div>

            <div
              data-part="qr"
              style={{
                alignSelf: "center",
                justifySelf: "end",
                width: "29cqw",
                height: "29cqw",
                flexShrink: 0,
                boxSizing: "border-box",
                padding: "2.2cqw",
                borderRadius: "2.6cqw",
                background: "#ffffff",
                boxShadow: "0 8px 24px rgba(0, 0, 0, 0.18)"
              }}
            >
              <img
                src={qrImage}
                alt={`QR code for ${name}`}
                crossOrigin="anonymous"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  display: "block",
                  imageRendering: "pixelated"
                }}
              />
            </div>
          </div>

          {/* Footer stays inside the card. */}
          <div
            data-part="footer"
            style={{
              position: "relative",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: "2cqw",
              fontSize: "clamp(8px, 1.8cqw, 14px)",
              color: "#d7e3ef",
              minWidth: 0
            }}
          >
            <span style={{ whiteSpace: "nowrap" }}>Scan to view records</span>
            <span style={{ color: "#cfdbe8", whiteSpace: "nowrap" }}>
              Authorized doctors only
            </span>
          </div>
        </div>
      </div>
    );
  }
);

const labelStyle: React.CSSProperties = {
  fontSize: "clamp(7.5px, 1.35cqw, 11px)",
  fontWeight: 600,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  color: "#8ea6bf",
  marginBottom: "0.6cqw",
  lineHeight: 1.1
};

const nameStyle: React.CSSProperties = {
  display: "-webkit-box" as React.CSSProperties["display"],
  WebkitLineClamp: 2,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  fontSize: "clamp(13px, 4cqw, 30px)",
  fontWeight: 700,
  lineHeight: 1.35,
  color: "#f5f8fc",
  letterSpacing: "-0.01em",
  overflowWrap: "anywhere",
  minWidth: 0
};

const idValueStyle: React.CSSProperties = {
  fontSize: "clamp(11px, 2.7cqw, 22px)",
  fontWeight: 700,
  lineHeight: 1.15,
  color: "#f2f6fa",
  letterSpacing: "0.01em",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  minWidth: 0
};

const bloodValueStyle: React.CSSProperties = {
  fontSize: "clamp(15px, 3.6cqw, 26px)",
  fontWeight: 700,
  lineHeight: 1.05,
  color: "#FFC64F",
  letterSpacing: "0.01em",
  whiteSpace: "nowrap"
};
