import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

export interface PaletteCommand {
  id: string;
  section: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Ctrl+K quick actions: switch profile, toggle mods/shaders, navigate, launch. */
export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    const list = q
      ? commands.filter((c) => normalize(`${c.label} ${c.section}`).includes(q))
      : commands;
    return list.slice(0, 40);
  }, [commands, query]);

  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!open) return null;

  const run = (i: number) => {
    const cmd = filtered[i];
    onClose();
    cmd?.run();
  };

  let lastSection = "";

  return (
    <div
      className="fixed inset-0 z-[100] flex justify-center bg-black/50 pt-[12vh] backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vx-pop flex h-fit max-h-[440px] w-[560px] flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#14141c] shadow-[0_30px_80px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-4">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, filtered.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(index);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
            placeholder="Digite um comando ou busque…"
            className="vx-palette-input h-[52px] flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-zinc-500"
            style={{ border: 0, boxShadow: "none", borderRadius: 0 }}
          />
          <span className="vx-kbd">Esc</span>
        </div>
        <div ref={listRef} className="overflow-y-auto p-1.5">
          {filtered.length === 0 && (
            <p className="p-6 text-center text-sm text-zinc-500">
              Nenhum resultado
            </p>
          )}
          {filtered.map((cmd, i) => {
            const header = cmd.section !== lastSection;
            lastSection = cmd.section;
            return (
              <div key={cmd.id}>
                {header && (
                  <p className="px-3 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-zinc-600">
                    {cmd.section}
                  </p>
                )}
                <button
                  type="button"
                  data-idx={i}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(i)}
                  className={`flex w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[13px] ${
                    i === index
                      ? "bg-white/[0.07] text-white"
                      : "text-zinc-400"
                  }`}
                >
                  <span className="flex h-4 w-4 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                    {cmd.icon}
                  </span>
                  <span className="flex-1 truncate">{cmd.label}</span>
                  {cmd.hint && <span className="vx-kbd">{cmd.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
