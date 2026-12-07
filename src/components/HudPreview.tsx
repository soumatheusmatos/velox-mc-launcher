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
  const isEnabled = (id: string) => hud.modules.some((m) => m.id === id && m.enabled);

  return (
    <div
      onMouseDown={registerClick}
      className="relative h-72 w-full overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(circle_at_50%_30%,#1e3a5f_0%,#0c1322_55%,#07090f_100%)] select-none cursor-crosshair"
    >
      {/* Subtle game horizon grid */}
      <div className="pointer-events-none absolute inset-0 opacity-20 bg-[linear-gradient(rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.08)_1px,transparent_1px)] bg-[size:28px_28px]" />

      {/* Top-left HUD cluster */}
      <div className="absolute left-3 top-3 flex flex-col gap-1.5 text-xs font-mono">
        {isEnabled("fps") && (
          <div className="rounded bg-black/55 px-2.5 py-1 text-emerald-300 backdrop-blur-sm border border-white/10">
            548 FPS <span className="text-zinc-500">· Sodium</span>
          </div>
        )}
        {isEnabled("cps") && (
          <div className="rounded bg-black/55 px-2.5 py-1 text-sky-300 backdrop-blur-sm border border-white/10">
            {cps} | 0 CPS
          </div>
        )}
        {isEnabled("coords") && (
          <div className="rounded bg-black/55 px-2.5 py-1 text-violet-200 backdrop-blur-sm border border-white/10">
            X: 142 · Y: 68 · Z: -410 <span className="text-zinc-400">(Plains)</span>
          </div>
        )}
      </div>

      {/* Top-right Ping */}
      {isEnabled("ping") && (
        <div className="absolute right-3 top-3 rounded bg-black/55 px-2.5 py-1 text-xs font-mono text-amber-300 backdrop-blur-sm border border-white/10">
          18 ms
        </div>
      )}

      {/* Center Crosshair */}
      {isEnabled("crosshair") && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-4 w-4">
            <span className="absolute left-1/2 top-0 h-4 w-[2px] -translate-x-1/2 bg-white/90 shadow" />
            <span className="absolute left-0 top-1/2 h-[2px] w-4 -translate-y-1/2 bg-white/90 shadow" />
          </div>
        </div>
      )}

      {/* Bottom-left Armor & Sprint */}
      <div className="absolute bottom-3 left-3 flex flex-col gap-1 text-[11px] font-mono">
        {hud.toggleSprint && (
          <span className="rounded bg-black/55 px-2 py-0.5 text-sky-300 border border-white/10">
            [Sprint: Ativo]
          </span>
        )}
        {isEnabled("armor") && (
          <div className="flex gap-1.5 rounded bg-black/55 px-2 py-1 text-zinc-200 border border-white/10">
            <span>⛑ 407</span>
            <span>🛡 592</span>
            <span>👖 555</span>
            <span>🥾 481</span>
          </div>
        )}
      </div>

      {/* Bottom-right Keystrokes (live interactive with WASD + Space + Click!) */}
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
              <div className="flex h-7 w-[58px] flex-col items-center justify-center rounded bg-black/60 border border-white/15 text-[10px] leading-tight text-zinc-200">
                <span>LMB</span>
                <span className="text-sky-400">{cps} CPS</span>
              </div>
              <div className="flex h-7 w-[58px] flex-col items-center justify-center rounded bg-black/60 border border-white/15 text-[10px] leading-tight text-zinc-200">
                <span>RMB</span>
                <span className="text-sky-400">0 CPS</span>
              </div>
            </div>
          )}
          {hud.keystrokesShowSpace && (
            <div
              className={`flex h-6 w-[120px] items-center justify-center rounded border text-[10px] transition ${
                pressed[" "]
                  ? "bg-sky-400 text-slate-950 border-sky-300 font-bold"
                  : "bg-black/60 text-zinc-200 border-white/15"
              }`}
            >
              ━━━━
            </div>
          )}
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-0.5 text-[10px] text-zinc-400">
        Preview ao vivo · teste WASD, Espaço ou clique aqui
      </div>
    </div>
  );
}

function KeyCap({ label, active }: { label: string; active: boolean }) {
  return (
    <div
      className={`flex h-9 w-9 items-center justify-center rounded border font-semibold transition ${
        active
          ? "bg-sky-400 text-slate-950 border-sky-300 scale-95"
          : "bg-black/60 text-zinc-100 border-white/15"
      }`}
    >
      {label}
    </div>
  );
}
