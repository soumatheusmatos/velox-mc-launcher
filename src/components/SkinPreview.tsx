import { useEffect, useRef, useState } from "react";
import type { SkinEntry } from "../types";

interface SkinPreviewProps {
  skin: SkinEntry;
  compact?: boolean;
  interactive?: boolean;
  animate?: boolean;
}

/**
 * Interactive 3D-perspective Minecraft character viewer supporting uploaded/official 64x64 skins
 * and built-in Velox palettes, with subtle idle motion and click-and-drag Y-axis rotation.
 */
export function SkinPreview({
  skin,
  compact = false,
  interactive = true,
  animate = true,
}: SkinPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [yaw, setYaw] = useState(interactive ? -16 : 0);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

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
      const isAlex = skin.variant === "slim" || skin.id === "default-alex";
      const skinTone = isAlex ? "#e5b899" : "#c69674";
      const hairColor = isAlex ? "#d97724" : "#3a2518";
      const eyeColor = isAlex ? "#3f8f29" : "#4b3ec4";
      const shirtColor = isAlex ? "#5ea83b" : "#18a4b8";
      const pantsColor = isAlex ? "#5d432c" : "#353a8a";
      const shoeColor = isAlex ? "#4d3826" : "#4f4f59";

      // Head + hair
      ctx.fillStyle = skinTone;
      ctx.fillRect(ox + armW * scale, oy, 8 * scale, 8 * scale);
      ctx.fillStyle = hairColor;
      ctx.fillRect(ox + armW * scale, oy, 8 * scale, 2.5 * scale);
      ctx.fillRect(ox + armW * scale, oy + 2.5 * scale, 1.5 * scale, 1.5 * scale);
      ctx.fillRect(ox + (armW + 6.5) * scale, oy + 2.5 * scale, 1.5 * scale, 1.5 * scale);
      if (isAlex) {
        ctx.fillRect(ox + (armW + 6) * scale, oy + 4 * scale, 2 * scale, 3 * scale);
      }
      // Eyes & mouth
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(ox + (armW + 1) * scale, oy + 4 * scale, 2 * scale, 1 * scale);
      ctx.fillRect(ox + (armW + 5) * scale, oy + 4 * scale, 2 * scale, 1 * scale);
      ctx.fillStyle = eyeColor;
      ctx.fillRect(ox + (armW + 2) * scale, oy + 4 * scale, 1 * scale, 1 * scale);
      ctx.fillRect(ox + (armW + 5) * scale, oy + 4 * scale, 1 * scale, 1 * scale);
      ctx.fillStyle = "#8a5a3c";
      ctx.fillRect(ox + (armW + 3) * scale, oy + 6 * scale, 2 * scale, 1 * scale);

      // Torso (Steve cyan shirt / Alex green tunic)
      ctx.fillStyle = shirtColor;
      ctx.fillRect(ox + armW * scale, oy + 8 * scale, 8 * scale, 12 * scale);
      ctx.fillStyle = isAlex ? "#3e7824" : "#138596";
      ctx.fillRect(ox + (armW + 3) * scale, oy + 8 * scale, 2 * scale, 2 * scale);

      // Arms (shirt sleeve + skin forearm)
      ctx.fillStyle = shirtColor;
      ctx.fillRect(ox, oy + 8 * scale, armW * scale, 4 * scale);
      ctx.fillRect(ox + (armW + 8) * scale, oy + 8 * scale, armW * scale, 4 * scale);
      ctx.fillStyle = skinTone;
      ctx.fillRect(ox, oy + 12 * scale, armW * scale, 8 * scale);
      ctx.fillRect(ox + (armW + 8) * scale, oy + 12 * scale, armW * scale, 8 * scale);

      // Legs & boots
      ctx.fillStyle = pantsColor;
      ctx.fillRect(ox + armW * scale, oy + 20 * scale, 4 * scale, 10 * scale);
      ctx.fillRect(ox + (armW + 4) * scale, oy + 20 * scale, 4 * scale, 10 * scale);
      ctx.fillStyle = shoeColor;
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
        ctx.drawImage(
          img,
          36,
          52,
          armW,
          12,
          ox + (armW + 8) * scale,
          oy + 8 * scale,
          armW * scale,
          12 * scale
        );
      } else {
        ctx.drawImage(
          img,
          44,
          20,
          armW,
          12,
          ox + (armW + 8) * scale,
          oy + 8 * scale,
          armW * scale,
          12 * scale
        );
      }
      ctx.drawImage(img, 4, 20, 4, 12, ox + armW * scale, oy + 20 * scale, 4 * scale, 12 * scale);
      if (img.height >= 64) {
        ctx.drawImage(
          img,
          20,
          52,
          4,
          12,
          ox + (armW + 4) * scale,
          oy + 20 * scale,
          4 * scale,
          12 * scale
        );
      } else {
        ctx.drawImage(
          img,
          4,
          20,
          4,
          12,
          ox + (armW + 4) * scale,
          oy + 20 * scale,
          4 * scale,
          12 * scale
        );
      }
    };
    img.onerror = drawStylized;
    img.src = skin.textureDataUrl;
  }, [skin, compact]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    setYaw((prev) => Math.max(-42, Math.min(42, prev + dx * 0.6)));
  };

  const onPointerUp = () => {
    draggingRef.current = false;
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      title={interactive ? "Arraste para girar o personagem em 3D" : undefined}
      style={{ perspective: "620px" }}
      className={`relative flex flex-col items-center justify-center ${
        interactive ? "cursor-grab active:cursor-grabbing" : ""
      }`}
    >
      <div className={animate ? "vx-char-sway" : ""}>
        <canvas
          ref={canvasRef}
          width={compact ? 110 : 210}
          height={compact ? 176 : 320}
          style={{
            transform: `rotateY(${yaw}deg) rotateX(2deg)`,
            transformStyle: "preserve-3d",
            transition: draggingRef.current ? "none" : "transform 160ms ease-out",
          }}
          className="mx-auto drop-shadow-[0_14px_18px_rgba(138,61,255,0.32)]"
        />
      </div>
      {/* Ground pixel shadow */}
      <div
        className={`mt-1 h-2 bg-black/55 ${compact ? "w-16" : "w-28"}`}
        style={{ filter: "blur(3px)" }}
      />
    </div>
  );
}
