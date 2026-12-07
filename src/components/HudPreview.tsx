import { useEffect, useState } from "react";
import type { ClientHudConfig } from "../types";

interface HudPreviewProps {
  hud: ClientHudConfig;
}

export function HudPreview({ hud }: HudPreviewProps) {
  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  const [clicks, setClicks] = useState<number[]>([]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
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
  const isEnabled = (id: string) =>
    hud.modules.some((m) => m.id === id && m.enabled);

  return (
    <div
      onMouseDown={registerClick}
      className="relative h-64 w-full overflow-hidden rounded-xl border border-[#232533] bg-[#0b0c12] select-none cursor-crosshair"
    >
      <div className="pointer-events-none absolute inset-0 opacity-20 bg-[linear-gradient(#26283a_1px,transparent_1px),linear-gradient(90deg,#26283a_1px,transparent_1px)] bg-[size:28px_28px]" />

      <div className="absolute left-3 top-3 flex flex-col gap-1.5 text-xs font-mono">
        {isEnabled("fps") && (
          <div className="rounded bg-[#13141c]/90 px-2.5 py-1 text-emerald-400 border border-[#262838]">
            562 FPS <span className="text-zinc-500">· Sodium</span>
          </div>
        )}
        {isEnabled("cps") && (
          <div className="rounded bg-[#13141c]/90 px-2.5 py-1 text-[#a599ff] border border-[#262838]">
            {cps} | 0 CPS
          </div>
        )}
        {isEnabled("coords") && (
          <div className="rounded bg-[#13141c]/90 px-2.5 py-1 text-zinc-200 border border-[#262838]">
            X: 142 · Y: 68 · Z: -410
          </div>
        )}
      </div>

      {isEnabled("ping") && (
        <div className="absolute right-3 top-3 rounded bg-[#13141c]/90 px-2.5 py-1 text-xs font-mono text-amber-300 border border-[#262838]">
          18 ms
        </div>
      )}

      {isEnabled("crosshair") && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-4 w-4">
            <span className="absolute left-1/2 top-0 h-4 w-[2px] -translate-x-1/2 bg-white/90" />
            <span className="absolute left-0 top-1/2 h-[2px] w-4 -translate-y-1/2 bg-white/90" />
          </div>
        </div>
      )}

      <div className="absolute bottom-3 left-3 flex flex-col gap-1 text-[11px] font-mono">
        {hud.toggleSprint && (
          <span className="rounded bg-[#13141c]/90 px-2 py-0.5 text-[#9d90ff] border border-[#262838]">
            [Sprint: Ativo]
          </span>
        )}
        {isEnabled("armor") && (
          <div className="flex gap-2 rounded bg-[#13141c]/90 px-2.5 py-1 text-zinc-200 border border-[#262838]">
            <span>407</span>
            <span>592</span>
            <span>555</span>
            <span>481</span>
          </div>
        )}
      </div>

      {isEnabled("keystrokes") && (
        <div className="absolute bottom-3 right-3 flex flex-col items-center gap-1 font-mono text-xs">
          <KeyCap label="W" active={!!pressed["W"]} />
          <div className="flex gap-1">
            <KeyCap label="A" active={!!pressed["A"]} />
            <KeyCap label="S" active={!!pressed["S"]} />
            <KeyCap label="D" active={!!pressed["D"]} />
          </div>
          {hud.keystrokesShowCps && (
            <div className="flex gap-1">
              <div className="flex h-7 w-[58px] flex-col items-center justify-center rounded bg-[#13141c]/90 border border-[#282a3b] text-[10px] leading-tight text-zinc-200">
                <span>LMB</span>
                <span className="text-[#8e7eff]">{cps} CPS</span>
              </div>
              <div className="flex h-7 w-[58px] flex-col items-center justify-center rounded bg-[#13141c]/90 border border-[#282a3b] text-[10px] leading-tight text-zinc-200">
                <span>RMB</span>
                <span className="text-[#8e7eff]">0 CPS</span>
              </div>
            </div>
          )}
          {hud.keystrokesShowSpace && (
            <div
              className={`flex h-6 w-[120px] items-center justify-center rounded border text-[10px] transition ${
                pressed[" "]
                  ? "bg-[#6d5bff] text-white border-[#8d7eff] font-bold"
                  : "bg-[#13141c]/90 text-zinc-300 border-[#282a3b]"
              }`}
            >
              ━━━━
            </div>
          )}
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-[#13141c]/85 px-2.5 py-0.5 text-[10px] text-zinc-400 border border-[#232533]">
        Preview ao vivo · teste WASD, Espaço ou clique
      </div>
    </div>
  );
}

function KeyCap({ label, active }: { label: string; active: boolean }) {
  return (
    <div
      className={`flex h-9 w-9 items-center justify-center rounded border font-semibold transition ${
        active
          ? "bg-[#6d5bff] text-white border-[#8d7eff] scale-95"
          : "bg-[#13141c]/90 text-zinc-200 border-[#282a3b]"
      }`}
    >
      {label}
    </div>
  );
}
