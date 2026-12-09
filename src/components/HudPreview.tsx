import { useEffect, useRef, useState } from "react";
import type { ClientHudConfig, HudModuleConfig } from "../types";

interface HudPreviewProps {
  hud: ClientHudConfig;
  selectedModuleId: string | null;
  onSelectModule: (id: string) => void;
  onUpdateModule: (
    id: string,
    patch: Partial<Pick<HudModuleConfig, "x" | "y" | "scale" | "accentColor">>
  ) => void;
}

/**
 * Interactive drag-and-drop Lunar-style HUD editor:
 * - Drag any enabled HUD module to reposition it (saved as % X/Y into config/velox-client.json).
 * - Click a module to customize its color & scale.
 * - Press WASD / Space or click the canvas to test Keystrokes & CPS live.
 */
export function HudPreview({
  hud,
  selectedModuleId,
  onSelectModule,
  onUpdateModule,
}: HudPreviewProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  const [clicks, setClicks] = useState<number[]>([]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        return;
      }
      const k = e.key.toUpperCase();
      if (["W", "A", "S", "D", " "].includes(k)) {
        setPressed((prev) => ({ ...prev, [k]: true }));
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toUpperCase();
      if (["W", "A", "S", "D", " "].includes(k)) {
        setPressed((prev) => ({ ...prev, [k]: false }));
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, []);

  const registerClick = () => {
    const now = Date.now();
    setClicks((prev) => [...prev.filter((t) => now - t < 1000), now]);
  };

  const cps = clicks.filter((t) => Date.now() - t < 1000).length;

  const startDrag = (e: React.PointerEvent, mod: HudModuleConfig) => {
    e.stopPropagation();
    onSelectModule(mod.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const currentPxX = (mod.x / 100) * rect.width;
    const currentPxY = (mod.y / 100) * rect.height;
    draggingRef.current = {
      id: mod.id,
      offsetX: e.clientX - rect.left - currentPxX,
      offsetY: e.clientY - rect.top - currentPxY,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onDragMove = (e: React.PointerEvent) => {
    const drag = draggingRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    const nextX = Math.round(
      Math.max(
        2,
        Math.min(86, ((e.clientX - rect.left - drag.offsetX) / rect.width) * 100)
      )
    );
    const nextY = Math.round(
      Math.max(
        3,
        Math.min(84, ((e.clientY - rect.top - drag.offsetY) / rect.height) * 100)
      )
    );
    onUpdateModule(drag.id, { x: nextX, y: nextY });
  };

  const stopDrag = () => {
    draggingRef.current = null;
  };

  const renderModuleBody = (mod: HudModuleConfig) => {
    switch (mod.id) {
      case "fps":
        return (
          <div
            className="border border-white/[0.07] bg-black/25/90 px-2.5 py-1 text-xs font-mono font-bold"
            style={{ color: mod.accentColor }}
          >
            562 FPS <span className="text-zinc-400">· Sodium</span>
          </div>
        );
      case "cps":
        return (
          <div
            className="border border-white/[0.07] bg-black/25/90 px-2.5 py-1 text-xs font-mono font-bold"
            style={{ color: mod.accentColor }}
          >
            {cps} | 0 CPS
          </div>
        );
      case "coords":
        return (
          <div
            className="border border-white/[0.07] bg-black/25/90 px-2.5 py-1 text-xs font-mono"
            style={{ color: mod.accentColor }}
          >
            X: 142 · Y: 68 · Z: -410
          </div>
        );
      case "ping":
        return (
          <div
            className="border border-white/[0.07] bg-black/25/90 px-2.5 py-1 text-xs font-mono font-bold"
            style={{ color: mod.accentColor }}
          >
            18 ms
          </div>
        );
      case "armor":
        return (
          <div
            className="flex gap-2 border border-white/[0.07] bg-black/25/90 px-2.5 py-1 text-[11px] font-mono"
            style={{ color: mod.accentColor }}
          >
            <span>407</span>
            <span>592</span>
            <span>555</span>
            <span>481</span>
          </div>
        );
      case "crosshair":
        return (
          <div className="relative h-5 w-5">
            <span
              className="absolute left-1/2 top-0 h-5 w-[2px] -translate-x-1/2"
              style={{ backgroundColor: mod.accentColor }}
            />
            <span
              className="absolute left-0 top-1/2 h-[2px] w-5 -translate-y-1/2"
              style={{ backgroundColor: mod.accentColor }}
            />
          </div>
        );
      case "keystrokes":
        return (
          <div className="flex flex-col items-center gap-1 font-mono text-xs">
            <KeyCap
              label="W"
              active={!!pressed["W"]}
              color={mod.accentColor}
            />
            <div className="flex gap-1">
              <KeyCap
                label="A"
                active={!!pressed["A"]}
                color={mod.accentColor}
              />
              <KeyCap
                label="S"
                active={!!pressed["S"]}
                color={mod.accentColor}
              />
              <KeyCap
                label="D"
                active={!!pressed["D"]}
                color={mod.accentColor}
              />
            </div>
            {hud.keystrokesShowCps && (
              <div className="flex gap-1">
                <div className="flex h-7 w-[58px] flex-col items-center justify-center border border-white/[0.07] bg-black/25/90 text-[10px] leading-tight text-zinc-200">
                  <span>LMB</span>
                  <span style={{ color: mod.accentColor }}>{cps} CPS</span>
                </div>
                <div className="flex h-7 w-[58px] flex-col items-center justify-center border border-white/[0.07] bg-black/25/90 text-[10px] leading-tight text-zinc-200">
                  <span>RMB</span>
                  <span style={{ color: mod.accentColor }}>0 CPS</span>
                </div>
              </div>
            )}
            {hud.keystrokesShowSpace && (
              <div
                className="flex h-6 w-[120px] items-center justify-center border text-[10px] font-bold transition"
                style={{
                  backgroundColor: pressed[" "]
                    ? mod.accentColor
                    : "rgba(19,20,28,0.9)",
                  color: pressed[" "] ? "#ffffff" : "#d4d4d8",
                  borderColor: pressed[" "] ? mod.accentColor : "#282a3b",
                }}
              >
                ━━━━
              </div>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      ref={stageRef}
      onMouseDown={registerClick}
      className="relative h-80 w-full overflow-hidden border border-white/[0.07] bg-[#0d0d14] select-none cursor-crosshair"
    >
      {/* Background grid */}
      <div className="pointer-events-none absolute inset-0 opacity-25 bg-[linear-gradient(#2c2e42_1px,transparent_1px),linear-gradient(90deg,#2c2e42_1px,transparent_1px)] bg-[size:28px_28px]" />

      {/* Draggable HUD Modules */}
      {hud.modules
        .filter((m) => m.enabled)
        .map((mod) => {
          const isSelected = selectedModuleId === mod.id;
          return (
            <div
              key={mod.id}
              onPointerDown={(e) => startDrag(e, mod)}
              onPointerMove={onDragMove}
              onPointerUp={stopDrag}
              onPointerCancel={stopDrag}
              style={{
                left: `${mod.x}%`,
                top: `${mod.y}%`,
                transform: `scale(${mod.scale})`,
                transformOrigin: "top left",
              }}
              className={`absolute cursor-move p-0.5 transition-shadow ${
                isSelected ? "ring-2 ring-[#8b5cf6] bg-[#8b5cf6]/10 z-20" : "z-10"
              }`}
              title={`Arraste para mover ${mod.label}`}
            >
              {renderModuleBody(mod)}
            </div>
          );
        })}

      {hud.toggleSprint && (
        <span className="pointer-events-none absolute bottom-9 left-3 border border-white/[0.07] bg-black/25/90 px-2 py-0.5 font-mono text-[11px] text-[#c4b5fd]">
          [Sprint: Ativo]
        </span>
      )}

      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 border border-white/[0.07] bg-[#14141d]/90 px-3 py-0.5 text-[10px] text-zinc-300">
        Arraste qualquer módulo para posicionar · Clique para mudar cor e escala · Teste WASD/Espaço
      </div>
    </div>
  );
}

function KeyCap({
  label,
  active,
  color,
}: {
  label: string;
  active: boolean;
  color: string;
}) {
  return (
    <div
      className="flex h-9 w-9 items-center justify-center border font-bold transition"
      style={{
        backgroundColor: active ? color : "rgba(19,20,28,0.9)",
        color: active ? "#ffffff" : "#e4e4e7",
        borderColor: active ? color : "#282a3b",
        transform: active ? "scale(0.95)" : "scale(1)",
      }}
    >
      {label}
    </div>
  );
}
