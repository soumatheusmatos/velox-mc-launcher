import { useEffect, useRef } from "react";

interface PixelSceneProps {
  variant?: "java" | "bedrock";
  pixelSize?: number;
  seed?: number;
  className?: string;
}

/**
 * Procedural pixel-art landscape drawn once on a tiny canvas and scaled up with
 * nearest-neighbour filtering. No image assets, redraws only on resize.
 */
export function PixelScene({
  variant = "java",
  pixelSize = 6,
  seed = 7,
  className = "",
}: PixelSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;

    const draw = () => {
      const rect = cv.getBoundingClientRect();
      const W = Math.ceil(rect.width / pixelSize);
      const H = Math.ceil(rect.height / pixelSize);
      if (!W || !H) return;
      cv.width = W;
      cv.height = H;
      const x = cv.getContext("2d");
      if (!x) return;

      let sd = seed;
      const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
      const bedrock = variant === "bedrock";

      const sky = x.createLinearGradient(0, 0, 0, H);
      if (bedrock) {
        sky.addColorStop(0, "#0c1a2e");
        sky.addColorStop(0.6, "#1e3a5f");
        sky.addColorStop(1, "#3b6e8f");
      } else {
        sky.addColorStop(0, "#0f0a24");
        sky.addColorStop(0.55, "#3b1f6e");
        sky.addColorStop(1, "#d9739a");
      }
      x.fillStyle = sky;
      x.fillRect(0, 0, W, H);

      // Stars
      for (let i = 0; i < (W * H) / 90; i++) {
        x.fillStyle = `rgba(255,255,255,${rnd() * 0.7})`;
        x.fillRect((rnd() * W) | 0, (rnd() * H * 0.5) | 0, 1, 1);
      }

      // Square moon
      const mx = (W * 0.58) | 0;
      const my = (H * 0.14) | 0;
      x.fillStyle = "rgba(255,255,255,0.08)";
      x.fillRect(mx - 3, my - 3, 12, 12);
      x.fillStyle = bedrock ? "#e2e8f0" : "#fde4f2";
      x.fillRect(mx, my, 6, 6);

      // Distant mountain layers
      const layer = (base: number, amp: number, col: string, step: number) => {
        let h = base;
        for (let i = 0; i < W; i += step) {
          h += Math.round((rnd() - 0.5) * amp);
          h = Math.max(H * 0.25, Math.min(H * 0.9, h));
          x.fillStyle = col;
          x.fillRect(i, h, step, H);
        }
      };
      layer(H * 0.5, 6, bedrock ? "#1b3350" : "#2a1650", 3);
      layer(H * 0.62, 5, bedrock ? "#15283f" : "#1d1038", 2);

      // Terrain: grass, dirt, stone and a few trees
      let h = H * 0.74;
      for (let i = 0; i < W; i++) {
        if (rnd() < 0.35) h += Math.round((rnd() - 0.5) * 3);
        h = Math.max(H * 0.66, Math.min(H * 0.84, h));
        x.fillStyle = bedrock ? "#2f6b3a" : "#3c7a3a";
        x.fillRect(i, h, 1, 1);
        x.fillStyle = bedrock ? "#245a2f" : "#2f6630";
        x.fillRect(i, h + 1, 1, 1);
        for (let j = h + 2; j < H; j++) {
          x.fillStyle =
            j < h + 5
              ? rnd() < 0.5
                ? "#6b4a2f"
                : "#5c3f28"
              : rnd() < 0.5
              ? "#4a4a55"
              : "#3e3e48";
          x.fillRect(i, j, 1, 1);
        }
        if (rnd() < 0.035 && i > W * 0.35) {
          const th = (4 + rnd() * 3) | 0;
          x.fillStyle = "#4a3020";
          x.fillRect(i, h - th, 1, th);
          x.fillStyle = bedrock ? "#1f5130" : "#235c2a";
          x.fillRect(i - 2, h - th - 3, 5, 3);
          x.fillRect(i - 1, h - th - 4, 3, 1);
        }
      }
    };

    draw();
    let t: number | undefined;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(draw, 100);
    });
    ro.observe(cv);
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
  }, [variant, pixelSize, seed]);

  return (
    <canvas
      ref={canvasRef}
      className={`h-full w-full ${className}`}
      style={{ imageRendering: "pixelated" }}
    />
  );
}
