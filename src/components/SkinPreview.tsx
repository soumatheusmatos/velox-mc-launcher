import { useEffect, useRef } from "react";
import type { SkinEntry } from "../types";

interface SkinPreviewProps {
  skin: SkinEntry;
  compact?: boolean;
}

export function SkinPreview({ skin, compact = false }: SkinPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const scale = compact ? 5 : 9;
    const armW = skin.variant === "slim" ? 3 : 4;
    const ox = Math.floor((canvas.width - (8 + armW * 2) * scale) / 2);
    const oy = compact ? 8 : 16;

    const drawStylized = () => {
      ctx.fillStyle = skin.headColor;
      ctx.fillRect(ox + armW * scale, oy, 8 * scale, 8 * scale);
      ctx.fillStyle = skin.accentColor;
      ctx.fillRect(ox + (armW + 1) * scale, oy + 3 * scale, 2 * scale, 1.5 * scale);
      ctx.fillRect(ox + (armW + 5) * scale, oy + 3 * scale, 2 * scale, 1.5 * scale);

      ctx.fillStyle = "#14151e";
      ctx.fillRect(ox + armW * scale, oy + 8 * scale, 8 * scale, 12 * scale);
      ctx.fillStyle = skin.accentColor;
      ctx.fillRect(ox + (armW + 3) * scale, oy + 10 * scale, 2 * scale, 6 * scale);

      ctx.fillStyle = skin.headColor;
      ctx.fillRect(ox, oy + 8 * scale, armW * scale, 12 * scale);
      ctx.fillRect(ox + (armW + 8) * scale, oy + 8 * scale, armW * scale, 12 * scale);

      ctx.fillStyle = "#101119";
      ctx.fillRect(ox + armW * scale, oy + 20 * scale, 4 * scale, 12 * scale);
      ctx.fillRect(ox + (armW + 4) * scale, oy + 20 * scale, 4 * scale, 12 * scale);

      ctx.fillStyle = skin.accentColor;
      ctx.fillRect(ox + armW * scale, oy + 30 * scale, 4 * scale, 2 * scale);
      ctx.fillRect(ox + (armW + 4) * scale, oy + 30 * scale, 4 * scale, 2 * scale);
    };

    if (!skin.textureDataUrl) {
      drawStylized();
      return;
    }

    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 8, 8, 8, 8, ox + armW * scale, oy, 8 * scale, 8 * scale);
      ctx.drawImage(img, 40, 8, 8, 8, ox + armW * scale, oy, 8 * scale, 8 * scale);
      ctx.drawImage(img, 20, 20, 8, 12, ox + armW * scale, oy + 8 * scale, 8 * scale, 12 * scale);
      if (img.height >= 64) {
        ctx.drawImage(img, 20, 36, 8, 12, ox + armW * scale, oy + 8 * scale, 8 * scale, 12 * scale);
      }
      ctx.drawImage(img, 44, 20, armW, 12, ox, oy + 8 * scale, armW * scale, 12 * scale);
      if (img.height >= 64) {
        ctx.drawImage(img, 36, 52, armW, 12, ox + (armW + 8) * scale, oy + 8 * scale, armW * scale, 12 * scale);
      } else {
        ctx.drawImage(img, 44, 20, armW, 12, ox + (armW + 8) * scale, oy + 8 * scale, armW * scale, 12 * scale);
      }
      ctx.drawImage(img, 4, 20, 4, 12, ox + armW * scale, oy + 20 * scale, 4 * scale, 12 * scale);
      if (img.height >= 64) {
        ctx.drawImage(img, 20, 52, 4, 12, ox + (armW + 4) * scale, oy + 20 * scale, 4 * scale, 12 * scale);
      } else {
        ctx.drawImage(img, 4, 20, 4, 12, ox + (armW + 4) * scale, oy + 20 * scale, 4 * scale, 12 * scale);
      }
    };
    img.onerror = drawStylized;
    img.src = skin.textureDataUrl;
  }, [skin, compact]);

  return (
    <canvas
      ref={canvasRef}
      width={compact ? 110 : 210}
      height={compact ? 176 : 320}
      className="mx-auto drop-shadow-[0_12px_20px_rgba(109,91,255,0.22)]"
    />
  );
}
