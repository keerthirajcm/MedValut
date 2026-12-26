const CARD_WIDTH = 1200;
const CARD_HEIGHT = Math.round(CARD_WIDTH / 1.65); // ~727

const BRAND = {
  navy: "#0A1837",
  navyDeep: "#08152E",
  navyInk: "#071226",
  coreTop: "#13294B",
  teal: "#22D3BE",
  cyan: "#4CC9F0",
  gold: "#FFC64F",
  goldLight: "#FFE09A",
  white: "#F5F9FF"
} as const;

function displayValue(value?: string | null): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : "Not available";
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load QR image."));
    img.src = src;
  });
}

/**
 * Draws the health card onto a canvas and returns a PNG blob.
 * Uses canvas drawing (not DOM screenshot) so the output is deterministic,
 * high-resolution, and not affected by the current viewport/layout.
 */
export async function renderHealthCardPng(options: {
  fullName: string;
  patientCode: string;
  bloodGroup?: string | null;
  qrImage: string;
}): Promise<Blob> {
  const { fullName, patientCode, bloodGroup, qrImage } = options;
  const name = displayValue(fullName);
  const healthId = displayValue(patientCode);
  const blood = displayValue(bloodGroup);

  const qr = await loadImage(qrImage);

  const scale = 2; // render at 2x for crisp output
  const w = CARD_WIDTH * scale;
  const h = CARD_HEIGHT * scale;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not supported in this browser.");
  }

  ctx.scale(scale, scale);
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const padX = 52;
  const padY = 44;
  const radius = 44;

  // Background
  roundRect(ctx, 0, 0, W, H, radius);
  const bg = ctx.createLinearGradient(0, 0, W * 0.6, H);
  bg.addColorStop(0, BRAND.navy);
  bg.addColorStop(0.45, BRAND.navyDeep);
  bg.addColorStop(1, BRAND.navyInk);
  ctx.fillStyle = bg;
  ctx.fill();

  // Subtle brand glow
  const glow1 = ctx.createRadialGradient(W * 0.15, H * 0.2, 0, W * 0.15, H * 0.2, W * 0.45);
  glow1.addColorStop(0, "rgba(34, 211, 190, 0.16)");
  glow1.addColorStop(1, "rgba(34, 211, 190, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  // Clip to rounded card for safety
  ctx.save();
  roundRect(ctx, 0, 0, W, H, radius);
  ctx.clip();

  // Brand header
  const markSize = 58;
  drawBrandMark(ctx, padX, padY - 4, markSize);

  const brandTextX = padX + markSize + 16;
  ctx.textBaseline = "top";
  ctx.fillStyle = BRAND.white;
  ctx.font = "700 42px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("MedVault", brandTextX, padY + 1);

  ctx.fillStyle = "#8ea6bf";
  ctx.font = "500 14px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Your Health. Securely Connected.", brandTextX + 1, padY + 49);

  ctx.fillStyle = "#9fb2c9";
  ctx.font = "500 24px 'Segoe UI', Arial, sans-serif";
  const rightLabel = "Patient ID Card";
  const rightLabelWidth = ctx.measureText(rightLabel).width;
  ctx.fillText(rightLabel, W - padX - rightLabelWidth, padY + 14);

  // Divider
  const dividerY = padY + 78;
  const divider = ctx.createLinearGradient(padX, 0, W - padX, 0);
  divider.addColorStop(0, BRAND.gold);
  divider.addColorStop(0.35, BRAND.goldLight);
  divider.addColorStop(1, BRAND.gold);
  roundRect(ctx, padX, dividerY, W - padX * 2, 4, 2);
  ctx.fillStyle = divider;
  ctx.fill();

  // Left column
  const leftX = padX;
  let y = dividerY + 44;

  // NAME
  ctx.fillStyle = "#8ea6bf";
  ctx.font = "600 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("NAME", leftX, y);
  y += 32;
  ctx.fillStyle = "#f5f8fc";
  ctx.font = "700 56px 'Segoe UI', Arial, sans-serif";
  y = drawWrappedText(ctx, name, leftX, y, W * 0.52, 62);

  y += 28;
  ctx.fillStyle = "#8ea6bf";
  ctx.font = "600 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("HEALTH ID", leftX, y);
  y += 34;
  ctx.fillStyle = "#f2f6fa";
  ctx.font = "700 48px 'Segoe UI', Arial, sans-serif";
  y = drawWrappedText(ctx, healthId, leftX, y, W * 0.52, 54);

  // Blood group (anchored above footer)
  const footerY = H - padY - 10;
  const bloodValueY = footerY - 52;
  const bloodLabelY = bloodValueY - 34;
  ctx.fillStyle = "#8ea6bf";
  ctx.font = "600 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("BLOOD GROUP", leftX, bloodLabelY);
  ctx.fillStyle = BRAND.gold;
  ctx.font = "700 54px 'Segoe UI', Arial, sans-serif";
  ctx.fillText(blood, leftX, bloodValueY);

  // QR block
  const qrOuterSize = 320;
  const qrOuterX = W - padX - qrOuterSize;
  const qrOuterY = dividerY + 48;
  const qrPad = 22;
  roundRect(ctx, qrOuterX, qrOuterY, qrOuterSize, qrOuterSize, 28);
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Draw QR crisp (nearest-neighbor feel by using integer sizing)
  const qrInner = qrOuterSize - qrPad * 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, qrOuterX + qrPad, qrOuterY + qrPad, qrInner, qrInner);
  ctx.imageSmoothingEnabled = true;

  // Footer
  ctx.font = "500 24px 'Segoe UI', Arial, sans-serif";
  ctx.fillStyle = "#d7e3ef";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Scan to view records", padX, footerY);
  const authText = "Authorized doctors only";
  const authW = ctx.measureText(authText).width;
  ctx.fillStyle = "#cfdbe8";
  ctx.fillText(authText, W - padX - authW, footerY);

  ctx.restore();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Failed to generate the health card image."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
): void {
  const scale = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const shieldPath = new Path2D(
    "M32 3.5c7.6 2.5 15.3 5 24 7.3v18.9c0 14.4-10.1 25.5-24 30.8C18.1 55.2 8 44.1 8 29.7V10.8c8.7-2.3 16.4-4.8 24-7.3Z"
  );
  const shield = ctx.createLinearGradient(9, 4, 55, 60);
  shield.addColorStop(0, BRAND.teal);
  shield.addColorStop(0.52, BRAND.cyan);
  shield.addColorStop(1, BRAND.teal);
  ctx.fillStyle = shield;
  ctx.fill(shieldPath);

  const corePath = new Path2D(
    "M32 8.4c6.2 2 12.5 4.1 19.4 5.9v15.4c0 11.7-8.1 20.7-19.4 25.2C20.7 50.4 12.6 41.4 12.6 29.7V14.3c6.9-1.8 13.2-3.9 19.4-5.9Z"
  );
  const core = ctx.createLinearGradient(32, 8, 32, 58);
  core.addColorStop(0, BRAND.coreTop);
  core.addColorStop(1, BRAND.navy);
  ctx.fillStyle = core;
  ctx.fill(corePath);

  const rim = ctx.createLinearGradient(44, 12, 52, 20);
  rim.addColorStop(0, BRAND.goldLight);
  rim.addColorStop(1, BRAND.gold);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.9;
  ctx.stroke(corePath);

  const pulsePath = new Path2D(
    "M20 44V24L28 34L30 29L32 40L34 29L36 34L44 24V44"
  );
  const pulse = ctx.createLinearGradient(20, 24, 45, 46);
  pulse.addColorStop(0, BRAND.white);
  pulse.addColorStop(0.5, BRAND.teal);
  pulse.addColorStop(1, BRAND.cyan);
  ctx.strokeStyle = pulse;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(pulsePath);

  ctx.fillStyle = BRAND.gold;
  ctx.beginPath();
  ctx.arc(47.8, 16.2, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    ctx.fillText("—", x, y);
    return y + lineHeight;
  }
  let line = "";
  let currentY = y;
  let lines = 0;
  const maxLines = 2;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, currentY);
      lines += 1;
      currentY += lineHeight;
      line = word;
      if (lines >= maxLines - 1) {
        // fit remaining on last line
        const remaining = [line, ...words.slice(i + 1)].join(" ");
        ctx.fillText(truncateToWidth(ctx, remaining, maxWidth), x, currentY);
        return currentY + lineHeight;
      }
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  let trimmed = text;
  while (trimmed.length > 0 && ctx.measureText(trimmed + ellipsis).width > maxWidth) {
    trimmed = trimmed.slice(0, -1).trimEnd();
  }
  return trimmed + ellipsis;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // revoke after a tick to avoid Safari issues
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadHealthCardPng(options: {
  fullName: string;
  patientCode: string;
  bloodGroup?: string | null;
  qrImage: string;
  fileName: string;
}): Promise<void> {
  const blob = await renderHealthCardPng(options);
  triggerDownload(blob, options.fileName.endsWith(".png") ? options.fileName : `${options.fileName}.png`);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "health-card";
}

export function healthCardFileName(patientCode: string): string {
  return sanitizeFileName(`${patientCode}-health-card`);
}

/**
 * Builds a single-page PDF with the PNG embedded. No external deps.
 * The PDF embeds the PNG as an image XObject.
 */
export async function downloadHealthCardPdf(options: {
  fullName: string;
  patientCode: string;
  bloodGroup?: string | null;
  qrImage: string;
  fileName: string;
}): Promise<void> {
  const pngBlob = await renderHealthCardPng(options);
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

  // Extract PNG dimensions from IHDR
  const width = readUint32BE(pngBytes, 16);
  const height = readUint32BE(pngBytes, 20);

  // PDF page size in points. Use the image aspect ratio, width 720pt.
  const pageW = 720;
  const pageH = Math.round((pageW * height) / width);

  // Build a minimal PDF. We embed the PNG using a FlateDecode is not needed;
  // we use an IDAT-pass-through approach is tricky, so instead we embed as
  // a JPEG would be easy but we have PNG. Easiest reliable way: store PNG
  // as an /Image with /Filter /FlateDecode is wrong for raw PNG.
  // Instead, convert to raw RGB and deflate-less? Too big.
  // Pragmatic fallback: generate the card as JPEG for PDF embedding.
  const jpegBlob = await pngToJpegBlob(pngBlob, 0.95);
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const { w: jpgW, h: jpgH } = getJpegSize(jpegBytes);

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;

  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    parts.push(bytes);
    pos += bytes.length;
  };
  const markObj = () => { offsets.push(pos); };

  push("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  // 1 catalog
  markObj();
  push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  // 2 pages
  markObj();
  push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  // 3 page
  markObj();
  push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );
  // 4 image
  markObj();
  const imgHeader = `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${jpgW} /Height ${jpgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`;
  push(imgHeader);
  push(jpegBytes);
  push("\nendstream\nendobj\n");
  // 5 contents
  const content = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  markObj();
  push(`5 0 obj\n<< /Length ${encoder.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);

  const xrefPos = pos;
  push(`xref\n0 ${offsets.length + 1}\n`);
  push("0000000000 65535 f \n");
  for (const off of offsets) {
    push(String(off).padStart(10, "0") + " 00000 n \n");
  }
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const pdfBlob = new Blob(parts as BlobPart[], { type: "application/pdf" });
  const name = options.fileName.endsWith(".pdf") ? options.fileName : `${options.fileName}.pdf`;
  triggerDownload(pdfBlob, name);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  ) >>> 0;
}

async function pngToJpegBlob(pngBlob: Blob, quality: number): Promise<Blob> {
  const url = URL.createObjectURL(pngBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to convert image for PDF."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported.");
    ctx.fillStyle = BRAND.navyInk;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Failed to encode PDF image."))), "image/jpeg", quality);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function getJpegSize(bytes: Uint8Array): { w: number; h: number } {
  // parse JPEG markers for SOF
  let i = 2; // skip SOI
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    i += 2;
    if (marker === 0xd8 || marker === 0xd9) continue;
    if (marker >= 0xd0 && marker <= 0xd7) continue; // RST
    const len = (bytes[i] << 8) | bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      const h = (bytes[i + 3] << 8) | bytes[i + 4];
      const w = (bytes[i + 5] << 8) | bytes[i + 6];
      return { w, h };
    }
    i += len;
  }
  return { w: 1200, h: 727 };
}


