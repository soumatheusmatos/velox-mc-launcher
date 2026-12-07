import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Box,
  Check,
  ChevronDown,
  Download,
  Home,
  Keyboard,
  Layers,
  LogOut,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Swords,
  Upload,
  User,
} from "lucide-react";
import {
  bootstrapLauncher,
  CORE_ENGINE_MODS,
  getDefaultCache,
  persistLauncherState,
  prepareFastLaunch,
  searchModrinthMods,
  SHADER_PRESETS,
  warmCacheBackground,
} from "./lib/bridge";
import { AuthModal, MicrosoftMark } from "./components/AuthModal";
import { SkinPreview } from "./components/SkinPreview";
import { HudPreview } from "./components/HudPreview";
import type {
  JavaInstallation,
  LaunchPreparationReport,
  ModCategory,
  ModrinthModInfo,
  OfficialAccount,
  SkinEntry,
  StartupCache,
  ToastNotice,
} from "./types";

type TabId = "home" | "versions" | "mods" | "skins" | "hud" | "settings";
type ModSubTab = "core" | "browse" | "shaders";

const CATEGORIES: ModCategory[] = [
  "Todos",
  "Motor Gráfico",
  "Shaders",
  "Performance",
  "Interface",
];

const ENGINE_NEWS = [
  {
    id: "v2",
    tag: "Atualização",
    tagColor: "bg-[#6d5bff] text-white",
    date: "Hoje",
    title: "Velox MC v0.2 — Novo Layout & Login Microsoft",
    summary:
      "Interface reformulada com visual fosco limpo, biblioteca de mods estilo explorer e fluxo OAuth Device Code.",
    accent: "#6d5bff",
  },
  {
    id: "engine",
    tag: "Engine",
    tagColor: "bg-emerald-600 text-white",
    date: "1.21.4",
    title: "Sodium + Iris + Lithium sincronizados em paralelo",
    summary:
      "Núcleo otimizado sem modpack pesado, pronto para shaders e alto FPS com Java 21 Generational ZGC.",
    accent: "#22c55e",
  },
  {
    id: "hud",
    tag: "Client",
    tagColor: "bg-zinc-700 text-zinc-100",
    date: "HUD",
    title: "Configuração unificada de Keystrokes & Menu Próprio",
    summary:
      "Todas as alterações de HUD e teclas são salvas instantaneamente em config/velox-client.json.",
    accent: "#a855f7",
  },
];

export default function App() {
  const [tab, setTab] = useState<TabId>("home");
  const [state, setState] = useState<StartupCache>(() => getDefaultCache());
  const [javaList, setJavaList] = useState<JavaInstallation[]>([]);
  const [coldStartMs, setColdStartMs] = useState<number>(1);
  const [launching, setLaunching] = useState(false);
  const [launchReport, setLaunchReport] =
    useState<LaunchPreparationReport | null>(null);
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Mods & Explorer state (Image 4 layout)
  const [modSubTab, setModSubTab] = useState<ModSubTab>("core");
  const [selectedCategory, setSelectedCategory] = useState<ModCategory>("Todos");
  const [topSearch, setTopSearch] = useState("");
  const [modQuery, setModQuery] = useState("");
  const [modResults, setModResults] = useState<ModrinthModInfo[]>([]);
  const [searchingMods, setSearchingMods] = useState(false);

  // Minimal toast notifications
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const toastIdRef = useRef(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (message: string, tone: ToastNotice["tone"] = "info") => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  };

  useEffect(() => {
    let active = true;
    bootstrapLauncher().then((payload) => {
      if (!active) return;
      setState(payload.state);
      setJavaList(payload.javaInstallations);
      setColdStartMs(payload.coldStartMs);
      if (payload.state.prewarmManifestCache) {
        void warmCacheBackground();
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updateState = (updater: (prev: StartupCache) => StartupCache) => {
    setState((prev) => {
      const next = updater(prev);
      void persistLauncherState(next);
      return next;
    });
  };

  const activeProfile = useMemo(
    () =>
      state.profiles.find((p) => p.id === state.activeProfileId) ??
      state.profiles[0],
    [state.profiles, state.activeProfileId]
  );

  const activeSkin = useMemo(
    () => state.skins.find((s) => s.active) ?? state.skins[0],
    [state.skins]
  );

  const filteredCoreMods = useMemo(() => {
    const q = modQuery.trim().toLowerCase();
    return CORE_ENGINE_MODS.filter((m) => {
      const catOk =
        selectedCategory === "Todos" || m.category === selectedCategory;
      const textOk =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [selectedCategory, modQuery]);

  const toggleMod = (slug: string) => {
    updateState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id !== activeProfile.id) return p;
        const exists = p.enabledMods.includes(slug);
        return {
          ...p,
          enabledMods: exists
            ? p.enabledMods.filter((m) => m !== slug)
            : [...p.enabledMods, slug],
        };
      }),
    }));
    notify(`Módulo "${slug}" atualizado.`, "info");
  };

  const handleShaderChange = (shaderId: string) => {
    updateState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id !== activeProfile.id) return p;
        const needsIris =
          shaderId !== "none" && !p.enabledMods.includes("iris");
        return {
          ...p,
          activeShader: shaderId === "none" ? null : shaderId,
          enabledMods: needsIris ? [...p.enabledMods, "iris"] : p.enabledMods,
        };
      }),
    }));
    notify(
      shaderId === "none"
        ? "Shaders desativados."
        : "Shader aplicado (Iris ativo).",
      "success"
    );
  };

  const handleLaunch = async () => {
    if (launching) return;
    setLaunching(true);
    try {
      const report = await prepareFastLaunch(
        activeProfile,
        Boolean(state.accountName)
      );
      setLaunchReport(report);
      notify(report.message, report.requiresMicrosoftAuth ? "warn" : "success");
      if (report.requiresMicrosoftAuth) {
        setAuthModalOpen(true);
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Erro ao preparar inicialização.",
        "warn"
      );
    } finally {
      setLaunching(false);
    }
  };

  const runModrinthSearch = async (queryText: string) => {
    const q = queryText.trim();
    if (!q) return;
    setModSubTab("browse");
    setSearchingMods(true);
    try {
      const hits = await searchModrinthMods(q, activeProfile.mcVersion, "mod");
      setModResults(hits);
    } catch {
      notify("Falha ao consultar a API do Modrinth.", "warn");
    } finally {
      setSearchingMods(false);
    }
  };

  const handleTopSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topSearch.trim()) return;
    setModQuery(topSearch);
    setTab("mods");
    void runModrinthSearch(topSearch);
  };

  const handleAuthorized = (account: OfficialAccount) => {
    updateState((prev) => ({
      ...prev,
      accountName: account.username,
      accountUuid: account.uuid,
    }));
    notify(`Conectado como ${account.username}.`, "success");
  };

  const handleDisconnect = () => {
    updateState((prev) => ({
      ...prev,
      accountName: null,
      accountUuid: null,
    }));
    notify("Conta Microsoft desconectada.", "info");
  };

  const selectSkin = (skinId: string) => {
    updateState((prev) => ({
      ...prev,
      skins: prev.skins.map((s) => ({ ...s, active: s.id === skinId })),
    }));
    notify("Skin selecionada.", "success");
  };

  const toggleSkinVariant = (skinId: string) => {
    updateState((prev) => ({
      ...prev,
      skins: prev.skins.map((s) =>
        s.id === skinId
          ? { ...s, variant: s.variant === "slim" ? "classic" : "slim" }
          : s
      ),
    }));
  };

  const handleSkinUpload = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.includes("png")) {
      notify("Envie uma textura PNG (64×64).", "warn");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (!dataUrl) return;
      const newSkin: SkinEntry = {
        id: `custom-${Date.now()}`,
        name: file.name.replace(/\.png$/i, ""),
        variant: "slim",
        textureDataUrl: dataUrl,
        headColor: "#1b1c29",
        accentColor: "#6d5bff",
        active: true,
      };
      updateState((prev) => ({
        ...prev,
        skins: [newSkin, ...prev.skins.map((s) => ({ ...s, active: false }))],
      }));
      notify(`Skin "${newSkin.name}" adicionada.`, "success");
    };
    reader.readAsDataURL(file);
  };

  const toggleHudModule = (moduleId: string) => {
    updateState((prev) => ({
      ...prev,
      hud: {
        ...prev.hud,
        modules: prev.hud.modules.map((m) =>
          m.id === moduleId ? { ...m, enabled: !m.enabled } : m
        ),
      },
    }));
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof Home }> = [
    { id: "home", label: "Início", icon: Home },
    { id: "versions", label: "Versões", icon: Layers },
    { id: "mods", label: "Mods & Shaders", icon: Puzzle },
    { id: "skins", label: "Skins", icon: User },
    { id: "hud", label: "Client & HUD", icon: Keyboard },
    { id: "settings", label: "Configurações", icon: Settings },
  ];

  const activeHudCount = state.hud.modules.filter((m) => m.enabled).length;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0e0f14] text-zinc-100">
      {/* Left Navigation Sidebar (PulseVisuals matte style) */}
      <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-[#1e202c] bg-[#111218] px-3.5 py-4">
        <div className="space-y-6">
          {/* Brand mark */}
          <div className="flex items-center gap-2.5 px-2">
            <Activity className="h-5 w-5 text-[#7c6bff]" />
            <span className="text-[15px] font-bold tracking-tight text-white">
              Velox MC
            </span>
          </div>

          {/* Nav items */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition cursor-pointer ${
                    active
                      ? "bg-[#6d5bff] text-white shadow-sm"
                      : "text-zinc-400 hover:bg-[#191a24] hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile Dock (PulseVisuals inspired) */}
        <div className="space-y-2.5">
          <div className="rounded-xl border border-[#222432] bg-[#161720] p-3">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2b2d3e] text-xs font-bold"
                style={{
                  backgroundColor: activeSkin.headColor,
                  color: activeSkin.accentColor,
                }}
              >
                {state.accountName
                  ? state.accountName.slice(0, 2).toUpperCase()
                  : "VX"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">
                  {state.accountName ?? "Sem conta"}
                </p>
                <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      state.accountName ? "bg-emerald-500" : "bg-zinc-500"
                    }`}
                  />
                  {state.accountName ? "Microsoft Oficial" : "Desconectado"}
                </span>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                onClick={() => setAuthModalOpen(true)}
                className="flex-1 rounded-lg bg-[#202230] py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-[#2a2d3e] transition cursor-pointer"
              >
                {state.accountName ? "Trocar" : "Conectar"}
              </button>
              {state.accountName && (
                <button
                  onClick={handleDisconnect}
                  title="Sair"
                  className="rounded-lg bg-[#202230] p-1.5 text-zinc-400 hover:bg-[#2a2d3e] hover:text-white transition cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <p className="px-1 text-[10px] text-zinc-600">
            Velox MC v0.2 · Boot {coldStartMs} ms
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Utility Header (PulseVisuals + Rage Craft clean strip) */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#1e202c] bg-[#111218] px-6">
          <p className="text-xs font-medium text-zinc-400">
            Bem-vindo de volta,{" "}
            <span className="text-zinc-100 font-semibold">
              {state.accountName ?? "Jogador"}
            </span>
          </p>

          <div className="flex items-center gap-3">
            <form onSubmit={handleTopSearchSubmit} className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={topSearch}
                onChange={(e) => setTopSearch(e.target.value)}
                placeholder="Buscar mods no Modrinth..."
                className="w-full rounded-lg border border-[#232533] bg-[#161720] py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-[#6d5bff]"
              />
            </form>

            <button
              onClick={() => setAuthModalOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-[#232533] bg-[#161720] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#34374c] transition cursor-pointer"
            >
              <MicrosoftMark />
              <span>{state.accountName ?? "Entrar"}</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto bg-[#0e0f14] p-6">
          {tab === "home" && (
            <div className="mx-auto flex max-w-[1060px] flex-col gap-5">
              {/* Hero Card (PulseVisuals inspired) */}
              <section className="vx-hero relative overflow-hidden rounded-2xl px-7 py-7">
                {/* Crisp geometric voxel artwork on right */}
                <VoxelBackdrop />

                <div className="relative z-10 max-w-xl space-y-4">
                  <div>
                    <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white">
                      Bem-vindo ao{" "}
                      <span className="text-[#7c6bff]">Velox MC</span>
                    </h1>
                    <p className="mt-1 text-xs text-zinc-400">
                      Motor gráfico otimizado com Sodium + Iris, abertura
                      instantânea e HUD própria.
                    </p>
                  </div>

                  {/* Primary Action Row: Solid Play + Version Dropdown */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      onClick={handleLaunch}
                      disabled={launching}
                      className="flex items-center gap-2 rounded-xl bg-[#6d5bff] px-7 py-3 text-sm font-semibold text-white hover:bg-[#7d6cff] active:scale-[0.99] transition cursor-pointer disabled:opacity-60"
                    >
                      {launching ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Swords className="h-4 w-4" />
                      )}
                      {launching ? "Preparando..." : "Jogar"}
                    </button>

                    {/* Version Selector Pill */}
                    <div className="relative">
                      <button
                        onClick={() => setVersionMenuOpen((v) => !v)}
                        className="flex items-center gap-2.5 rounded-xl border border-[#2a2c3d] bg-[#161720] px-4 py-3 text-sm font-medium text-zinc-100 hover:border-[#3a3d54] transition cursor-pointer"
                      >
                        <Box className="h-4 w-4 text-zinc-400" />
                        <span>{activeProfile.name}</span>
                        <ChevronDown className="h-4 w-4 text-zinc-400" />
                      </button>

                      {versionMenuOpen && (
                        <div className="absolute left-0 top-14 z-30 w-56 rounded-xl border border-[#2a2c3d] bg-[#161720] p-1.5 shadow-xl">
                          {state.profiles.map((p) => (
                            <button
                              key={p.id}
                              onClick={() => {
                                updateState((prev) => ({
                                  ...prev,
                                  activeProfileId: p.id,
                                }));
                                setVersionMenuOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition cursor-pointer ${
                                p.id === activeProfile.id
                                  ? "bg-[#6d5bff] text-white"
                                  : "text-zinc-300 hover:bg-[#202230]"
                              }`}
                            >
                              <div>
                                <div className="font-semibold">{p.name}</div>
                                <div className="text-[10px] opacity-80">
                                  Fabric {p.loaderVersion} · {p.mcVersion}
                                </div>
                              </div>
                              {p.id === activeProfile.id && (
                                <Check className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Microsoft Nickname Pill right under Play (PulseVisuals signature detail) */}
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#262838] bg-[#12131b] px-3 py-1.5 text-xs text-zinc-300 hover:border-[#3a3d54] transition cursor-pointer"
                  >
                    <MicrosoftMark />
                    <span className="text-zinc-500">Conta:</span>
                    <span className="font-semibold text-white">
                      {state.accountName ?? "Conectar Microsoft"}
                    </span>
                  </button>
                </div>
              </section>

              {/* Launch Preparation Status (if triggered) */}
              {launchReport && (
                <section className="vx-surface rounded-xl p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-100">
                      {launchReport.message}
                    </span>
                    <span className="rounded-md bg-[#202230] px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                      {launchReport.loader} · {launchReport.elapsedMs} ms
                    </span>
                  </div>
                  <div className="mt-2 overflow-x-auto rounded-lg bg-[#0e0f14] px-3 py-2 font-mono text-[11px] text-zinc-400 border border-[#202230]">
                    {launchReport.jvmArgs.join(" ")}
                  </div>
                </section>
              )}

              {/* Main 2-Column Split (Left: LMCL Content Strip + PulseVisuals Feed | Right: Rage Craft Skin Stage) */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_300px]">
                <div className="flex flex-col gap-5">
                  {/* 3-Card Content Management Strip (Image 3 LMCL inspired) */}
                  <div className="grid grid-cols-3 gap-3">
                    <button
                      onClick={() => setTab("mods")}
                      className="vx-surface rounded-xl p-4 text-left hover:border-[#363950] transition cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-zinc-400">
                        Mods Otimizados
                      </span>
                      <p className="mt-1.5 text-lg font-bold text-white">
                        {activeProfile.enabledMods.length} ativos
                      </p>
                      <p className="mt-0.5 text-[11px] text-emerald-400">
                        Sodium + Lithium prontos
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        setModSubTab("shaders");
                        setTab("mods");
                      }}
                      className="vx-surface rounded-xl p-4 text-left hover:border-[#363950] transition cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-zinc-400">
                        Shaders Iris
                      </span>
                      <p className="mt-1.5 truncate text-lg font-bold text-white">
                        {activeProfile.activeShader ? "Ativo" : "Desativado"}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#8f80ff]">
                        {activeProfile.activeShader
                          ? activeProfile.activeShader.replace(".zip", "")
                          : "FPS Máximo"}
                      </p>
                    </button>

                    <button
                      onClick={() => setTab("hud")}
                      className="vx-surface rounded-xl p-4 text-left hover:border-[#363950] transition cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-zinc-400">
                        Client & HUD
                      </span>
                      <p className="mt-1.5 text-lg font-bold text-white">
                        {activeHudCount} módulos
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        Keystrokes · FPS · CPS
                      </p>
                    </button>
                  </div>

                  {/* Updates & News List (PulseVisuals style) */}
                  <div className="vx-surface rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-sm font-semibold text-white">
                        Novidades & Engine
                      </h2>
                      <span className="text-[11px] text-zinc-500">
                        Java 21 · {activeProfile.memoryMb / 1024} GB RAM
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {ENGINE_NEWS.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3.5 rounded-xl border border-[#222432] bg-[#12131b] p-3"
                        >
                          <div
                            className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg border border-[#292b3b]"
                            style={{
                              background: `linear-gradient(135deg, ${item.accent}28 0%, #161720 100%)`,
                            }}
                          >
                            <Sparkles
                              className="h-5 w-5"
                              style={{ color: item.accent }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${item.tagColor}`}
                              >
                                {item.tag}
                              </span>
                              <span className="text-[10px] text-zinc-500">
                                {item.date}
                              </span>
                            </div>
                            <p className="mt-1 truncate text-xs font-semibold text-white">
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-zinc-400">
                              {item.summary}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Skin Panel + Quick Toggles (Rage Craft right card feel) */}
                <div className="vx-surface flex flex-col justify-between rounded-2xl p-4">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white">
                        Sua Skin
                      </span>
                      <span className="rounded-md bg-[#202230] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                        {activeSkin.variant === "slim" ? "Slim" : "Classic"}
                      </span>
                    </div>

                    <div className="my-3 flex flex-col items-center rounded-xl border border-[#222432] bg-[#111218] py-3">
                      <SkinPreview skin={activeSkin} compact />
                      <p className="mt-1 text-xs font-semibold text-white">
                        {activeSkin.name}
                      </p>
                    </div>

                    <button
                      onClick={() => setTab("skins")}
                      className="w-full rounded-xl border border-[#2a2c3d] bg-[#1b1c27] py-2 text-xs font-semibold text-zinc-100 hover:border-[#6d5bff] transition cursor-pointer"
                    >
                      Trocar Skin no Menu
                    </button>
                  </div>

                  {/* Quick toggles */}
                  <div className="mt-4 space-y-2 border-t border-[#222432] pt-3.5">
                    <span className="text-[11px] font-medium text-zinc-400">
                      Atalhos Rápidos
                    </span>
                    {[
                      {
                        label: "Sodium (FPS)",
                        active: activeProfile.enabledMods.includes("sodium"),
                        onToggle: () => toggleMod("sodium"),
                      },
                      {
                        label: "Iris Shaders",
                        active: activeProfile.enabledMods.includes("iris"),
                        onToggle: () => toggleMod("iris"),
                      },
                      {
                        label: "Teclas (Keystrokes)",
                        active: state.hud.modules.some(
                          (m) => m.id === "keystrokes" && m.enabled
                        ),
                        onToggle: () => toggleHudModule("keystrokes"),
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="text-zinc-300">{row.label}</span>
                        <Switch checked={row.active} onChange={row.onToggle} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "versions" && (
            <div className="mx-auto max-w-[1060px] space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Versões & Perfis
                </h2>
                <p className="text-xs text-zinc-400">
                  Perfis pré-otimizados com Fabric Loader e flags Java 21.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {state.profiles.map((profile) => {
                  const selected = profile.id === activeProfile.id;
                  return (
                    <div
                      key={profile.id}
                      className={`rounded-2xl p-5 transition border ${
                        selected
                          ? "border-[#6d5bff] bg-[#161724]"
                          : "border-[#232533] bg-[#161720]"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <span className="rounded-md bg-[#202230] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                            MC {profile.mcVersion} · Fabric{" "}
                            {profile.loaderVersion}
                          </span>
                          <h3 className="mt-2 text-base font-bold text-white">
                            {profile.name}
                          </h3>
                          <p className="mt-1 text-xs text-zinc-400">
                            {profile.enabledMods.length} mods ativos ·{" "}
                            {profile.memoryMb / 1024} GB RAM ·{" "}
                            {profile.jvmPreset.toUpperCase()}
                          </p>
                        </div>

                        <button
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              activeProfileId: profile.id,
                            }))
                          }
                          className={`rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                            selected
                              ? "bg-[#6d5bff] text-white"
                              : "bg-[#222433] text-zinc-200 hover:bg-[#2c2f42]"
                          }`}
                        >
                          {selected ? "Selecionado" : "Usar Perfil"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "mods" && (
            /* Image 4 (Modrinth / XMCL Explorer) inspired layout */
            <div className="mx-auto max-w-[1060px] space-y-4">
              {/* Top Filter Toolbar */}
              <div className="vx-surface flex flex-wrap items-center gap-2.5 rounded-xl p-2.5">
                <div className="flex rounded-lg bg-[#0e0f14] p-1 border border-[#222432]">
                  {(
                    [
                      { id: "core", label: "Engine Core" },
                      { id: "browse", label: "Explorar Modrinth" },
                      { id: "shaders", label: "Shaders Iris" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setModSubTab(t.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        modSubTab === t.id
                          ? "bg-[#6d5bff] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <span className="rounded-lg border border-[#262838] bg-[#111218] px-3 py-1.5 text-xs font-mono text-zinc-300">
                  {activeProfile.mcVersion} · Fabric
                </span>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (modSubTab === "browse") {
                      void runModrinthSearch(modQuery);
                    }
                  }}
                  className="relative flex flex-1 min-w-[200px] gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      value={modQuery}
                      onChange={(e) => setModQuery(e.target.value)}
                      placeholder={
                        modSubTab === "browse"
                          ? "Pesquisar mods no Modrinth (ex.: zoomify, continuity)..."
                          : "Filtrar módulos da engine..."
                      }
                      className="w-full rounded-lg border border-[#262838] bg-[#0e0f14] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#6d5bff]"
                    />
                  </div>
                  {modSubTab === "browse" && (
                    <button
                      type="submit"
                      disabled={searchingMods}
                      className="rounded-lg bg-[#6d5bff] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer disabled:opacity-60"
                    >
                      {searchingMods ? "Buscando..." : "Buscar"}
                    </button>
                  )}
                </form>
              </div>

              {/* 2-Column Explorer Grid: Main Mod Rows + Right Category Rail */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_210px]">
                {/* Left List */}
                <div className="space-y-2.5">
                  {modSubTab === "core" &&
                    filteredCoreMods.map((mod) => {
                      const enabled = activeProfile.enabledMods.includes(
                        mod.slug
                      );
                      return (
                        <div
                          key={mod.slug}
                          className="vx-surface flex items-center gap-4 rounded-xl p-3.5 hover:border-[#32354a] transition"
                        >
                          <div
                            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-white"
                            style={{ backgroundColor: `${mod.badgeColor}22`, border: `1px solid ${mod.badgeColor}55`, color: mod.badgeColor }}
                          >
                            {mod.name.slice(0, 2).toUpperCase()}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="text-sm font-bold text-white">
                                {mod.name}
                              </h3>
                              <span className="text-[11px] text-zinc-500">
                                por {mod.author} · {mod.downloadsLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-zinc-400">
                              {mod.role}
                            </p>
                          </div>

                          <span className="hidden sm:inline-block rounded-md bg-[#202230] px-2.5 py-1 text-[10px] font-medium text-zinc-300">
                            {mod.category}
                          </span>

                          <Switch
                            checked={enabled}
                            onChange={() => toggleMod(mod.slug)}
                          />
                        </div>
                      );
                    })}

                  {modSubTab === "browse" && (
                    <>
                      {modResults.length === 0 && !searchingMods && (
                        <div className="vx-surface rounded-xl p-8 text-center text-xs text-zinc-400">
                          Digite um nome na barra acima (ex.:{" "}
                          <span className="text-zinc-200">zoomify</span>,{" "}
                          <span className="text-zinc-200">appleskin</span> ou{" "}
                          <span className="text-zinc-200">continuity</span>) e
                          clique em <strong>Buscar</strong> para pesquisar
                          direto na API oficial do Modrinth.
                        </div>
                      )}
                      {modResults.map((hit) => {
                        const installed = activeProfile.enabledMods.includes(
                          hit.slug
                        );
                        return (
                          <div
                            key={hit.slug}
                            className="vx-surface flex items-center gap-4 rounded-xl p-3.5"
                          >
                            {hit.iconUrl ? (
                              <img
                                src={hit.iconUrl}
                                alt={hit.title}
                                className="h-12 w-12 shrink-0 rounded-xl bg-[#0e0f14] object-cover border border-[#262838]"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#202230] text-xs font-bold text-zinc-300">
                                MOD
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <h3 className="truncate text-sm font-bold text-white">
                                  {hit.title}
                                </h3>
                                <span className="text-[11px] text-zinc-500">
                                  {hit.downloads.toLocaleString("pt-BR")}{" "}
                                  downloads
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-zinc-400">
                                {hit.description}
                              </p>
                            </div>

                            <button
                              onClick={() => toggleMod(hit.slug)}
                              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                                installed
                                  ? "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
                                  : "bg-[#6d5bff] text-white hover:bg-[#7d6cff]"
                              }`}
                            >
                              {installed ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              {installed ? "Ativo" : "Instalar"}
                            </button>
                          </div>
                        );
                      })}
                    </>
                  )}

                  {modSubTab === "shaders" && (
                    <div className="space-y-2.5">
                      {SHADER_PRESETS.map((sh) => {
                        const selected =
                          (activeProfile.activeShader ?? "none") === sh.id;
                        return (
                          <button
                            key={sh.id}
                            onClick={() => handleShaderChange(sh.id)}
                            className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition cursor-pointer ${
                              selected
                                ? "border-[#6d5bff] bg-[#181829]"
                                : "border-[#232533] bg-[#161720] hover:border-[#32354a]"
                            }`}
                          >
                            <div>
                              <p className="text-sm font-semibold text-white">
                                {sh.label}
                              </p>
                              <p className="text-xs text-zinc-400">
                                Compatível com Iris Shaders + Sodium
                              </p>
                            </div>
                            <span
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                selected
                                  ? "bg-[#6d5bff] text-white"
                                  : "bg-[#202230] text-zinc-300"
                              }`}
                            >
                              {selected ? "Selecionado" : sh.tag}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Category Filter Rail (Image 4 signature detail) */}
                <aside className="vx-surface-soft h-fit rounded-xl p-3 space-y-1">
                  <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Categorias
                  </p>
                  {CATEGORIES.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        onClick={() => {
                          setSelectedCategory(cat);
                          setModSubTab("core");
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition cursor-pointer ${
                          active
                            ? "bg-[#6d5bff] text-white"
                            : "text-zinc-400 hover:bg-[#1a1b25] hover:text-zinc-100"
                        }`}
                      >
                        <span>{cat}</span>
                      </button>
                    );
                  })}
                </aside>
              </div>
            </div>
          )}

          {tab === "skins" && (
            <div className="mx-auto grid max-w-[1060px] grid-cols-1 gap-5 md:grid-cols-[300px_1fr]">
              <div className="vx-surface flex flex-col items-center justify-between rounded-2xl p-5">
                <div className="w-full text-center">
                  <h2 className="text-base font-bold text-white">
                    {activeSkin.name}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {activeSkin.variant === "slim"
                      ? "Modelo Slim (Alex 3px)"
                      : "Modelo Classic (Steve 4px)"}
                  </p>
                </div>

                <div className="my-3">
                  <SkinPreview skin={activeSkin} />
                </div>

                <div className="flex w-full gap-2">
                  <button
                    onClick={() => toggleSkinVariant(activeSkin.id)}
                    className="flex-1 rounded-xl border border-[#2a2c3d] bg-[#1a1b26] py-2 text-xs font-medium text-zinc-200 hover:border-[#3c3f56] transition cursor-pointer"
                  >
                    Slim / Classic
                  </button>
                  <button
                    onClick={() =>
                      notify(
                        state.accountName
                          ? "Skin salva e sincronizada com a conta oficial."
                          : "Skin aplicada no menu. Conecte sua conta Microsoft para enviar à Mojang.",
                        "success"
                      )
                    }
                    className="flex-1 rounded-xl bg-[#6d5bff] py-2 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer"
                  >
                    Aplicar Skin
                  </button>
                </div>
              </div>

              <div className="vx-surface flex flex-col gap-4 rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Biblioteca de Skins
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Selecione ou importe um arquivo PNG 64×64 direto no menu.
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png"
                    className="hidden"
                    onChange={(e) => handleSkinUpload(e.target.files?.[0])}
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-2 rounded-xl bg-[#6d5bff] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar PNG
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {state.skins.map((skin) => (
                    <button
                      key={skin.id}
                      onClick={() => selectSkin(skin.id)}
                      className={`flex flex-col items-center rounded-xl border p-3 text-center transition cursor-pointer ${
                        skin.active
                          ? "border-[#6d5bff] bg-[#181829]"
                          : "border-[#232533] bg-[#12131b] hover:border-[#34374c]"
                      }`}
                    >
                      <SkinPreview skin={skin} compact />
                      <span className="mt-1 text-xs font-semibold text-white">
                        {skin.name}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {skin.variant === "slim" ? "Slim" : "Classic"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "hud" && (
            <div className="mx-auto max-w-[1060px] space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">Client & HUD</h2>
                <p className="text-xs text-zinc-400">
                  Módulos salvos automaticamente em{" "}
                  <code className="text-[#9d90ff]">
                    config/velox-client.json
                  </code>
                  .
                </p>
              </div>

              <HudPreview hud={state.hud} />

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="vx-surface rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 px-1">
                    Módulos na Tela
                  </h3>
                  {state.hud.modules.map((mod) => (
                    <div
                      key={mod.id}
                      className="flex items-center justify-between rounded-xl border border-[#222432] bg-[#12131b] px-3.5 py-2.5"
                    >
                      <span className="text-xs font-medium text-zinc-100">
                        {mod.label}
                      </span>
                      <Switch
                        checked={mod.enabled}
                        onChange={() => toggleHudModule(mod.id)}
                      />
                    </div>
                  ))}
                </div>

                <div className="vx-surface rounded-2xl p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 px-1">
                    Opções do Client
                  </h3>
                  {(
                    [
                      {
                        key: "customMainMenu",
                        label: "Menu inicial próprio",
                        desc: "Interface limpa substituindo o menu vanilla.",
                      },
                      {
                        key: "toggleSprint",
                        label: "Toggle Sprint",
                        desc: "Mantém corrida ativa com um toque.",
                      },
                      {
                        key: "fullbright",
                        label: "Fullbright",
                        desc: "Visibilidade total em cavernas.",
                      },
                      {
                        key: "keystrokesShowCps",
                        label: "LMB / RMB + CPS nas Teclas",
                        desc: "Exibe cliques por segundo no Keystrokes.",
                      },
                      {
                        key: "minimalNotifications",
                        label: "Notificações simples",
                        desc: "Avisos enxutos e discretos no canto.",
                      },
                    ] as const
                  ).map((opt) => (
                    <div
                      key={opt.key}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#222432] bg-[#12131b] px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-xs font-medium text-zinc-100">
                          {opt.label}
                        </p>
                        <p className="text-[11px] text-zinc-500">{opt.desc}</p>
                      </div>
                      <Switch
                        checked={state.hud[opt.key]}
                        onChange={() =>
                          updateState((prev) => ({
                            ...prev,
                            hud: { ...prev.hud, [opt.key]: !prev.hud[opt.key] },
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "settings" && (
            <div className="mx-auto max-w-3xl space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Configurações</h2>
                <p className="text-xs text-zinc-400">
                  Conta oficial Microsoft, Java 21, alocação de RAM e cache de
                  boot rápido.
                </p>
              </div>

              {/* Microsoft Auth Config Card */}
              <div className="vx-surface rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <MicrosoftMark />
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        Conta Oficial Microsoft (OAuth)
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Exclusivo para contas originais Mojang/Microsoft.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-[#6d5bff] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Abrir Login
                  </button>
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-300">
                    Azure Application (client) ID
                  </label>
                  <input
                    value={state.azureClientId}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        azureClientId: e.target.value,
                      }))
                    }
                    placeholder="Cole aqui seu Application (client) ID do Azure"
                    className="mt-1.5 w-full rounded-xl border border-[#262838] bg-[#0e0f14] px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#6d5bff]"
                  />
                </div>
              </div>

              {/* Java & RAM Card */}
              <div className="vx-surface rounded-2xl p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      Memória RAM Alocada
                    </span>
                    <span className="font-mono text-[#9d90ff]">
                      {activeProfile.memoryMb} MB (
                      {(activeProfile.memoryMb / 1024).toFixed(1)} GB)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2048}
                    max={12288}
                    step={512}
                    value={activeProfile.memoryMb}
                    onChange={(e) => {
                      const memoryMb = Number(e.target.value);
                      updateState((prev) => ({
                        ...prev,
                        profiles: prev.profiles.map((p) =>
                          p.id === activeProfile.id ? { ...p, memoryMb } : p
                        ),
                      }));
                    }}
                    className="mt-2 w-full accent-[#6d5bff]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-white">
                      Flags JVM
                    </label>
                    <select
                      value={activeProfile.jvmPreset}
                      onChange={(e) => {
                        const jvmPreset = e.target.value;
                        updateState((prev) => ({
                          ...prev,
                          profiles: prev.profiles.map((p) =>
                            p.id === activeProfile.id ? { ...p, jvmPreset } : p
                          ),
                        }));
                      }}
                      className="mt-1.5 w-full rounded-xl border border-[#262838] bg-[#0e0f14] px-3 py-2 text-xs text-white outline-none"
                    >
                      <option value="zgc-gen">
                        Java 21 Generational ZGC (Menor latência)
                      </option>
                      <option value="aikar">Aikar G1GC</option>
                      <option value="default">Padrão</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-white">
                      Instalação Java
                    </label>
                    <select
                      value={state.javaPath ?? ""}
                      onChange={(e) =>
                        updateState((prev) => ({
                          ...prev,
                          javaPath: e.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-xl border border-[#262838] bg-[#0e0f14] px-3 py-2 text-xs text-white outline-none"
                    >
                      {javaList.length > 0 ? (
                        javaList.map((j) => (
                          <option key={j.path} value={j.path}>
                            Java {j.major} · {j.path}
                          </option>
                        ))
                      ) : (
                        <option value={state.javaPath ?? ""}>
                          {state.javaPath ?? "Nenhum Java detectado"}
                        </option>
                      )}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#222432] bg-[#12131b] p-3.5">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Pré-aquecer cache de manifestos em segundo plano
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Garante abertura instantânea sem travar em requisições de
                      rede.
                    </p>
                  </div>
                  <Switch
                    checked={state.prewarmManifestCache}
                    onChange={() =>
                      updateState((prev) => ({
                        ...prev,
                        prewarmManifestCache: !prev.prewarmManifestCache,
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Real Microsoft Device Code Login Modal */}
      <AuthModal
        open={authModalOpen}
        azureClientId={state.azureClientId}
        onSaveClientId={(azureClientId) =>
          updateState((prev) => ({ ...prev, azureClientId }))
        }
        onAuthorized={handleAuthorized}
        onClose={() => setAuthModalOpen(false)}
      />

      {/* Minimal, clean notifications */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-xl border px-3.5 py-2 text-xs font-medium shadow-xl ${
              toast.tone === "success"
                ? "border-emerald-500/35 bg-[#122019] text-emerald-200"
                : toast.tone === "warn"
                ? "border-amber-500/35 bg-[#221b11] text-amber-200"
                : "border-[#2b2d3d] bg-[#161720] text-zinc-100"
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}

function Switch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`h-5 w-9 shrink-0 rounded-full p-0.5 transition cursor-pointer ${
        checked ? "bg-[#6d5bff]" : "bg-[#2a2c3b]"
      }`}
    >
      <div
        className={`h-4 w-4 rounded-full bg-white transition ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

function VoxelBackdrop() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 420 220"
      className="pointer-events-none absolute right-0 top-0 h-full w-[420px] opacity-85"
    >
      <defs>
        <linearGradient id="vxFade" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#13141b" stopOpacity="1" />
          <stop offset="45%" stopColor="#13141b" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#13141b" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* Subtle stylized voxel blocks & amethyst crystal motif */}
      <g opacity="0.55">
        <rect x="210" y="24" width="44" height="44" rx="4" fill="#1d1f2e" />
        <rect x="262" y="16" width="54" height="54" rx="4" fill="#23253a" />
        <rect x="324" y="34" width="48" height="48" rx="4" fill="#1a1c29" />
        <rect x="236" y="78" width="52" height="52" rx="4" fill="#24223d" />
        <rect x="296" y="88" width="58" height="58" rx="4" fill="#2c2752" />
        <rect x="362" y="96" width="44" height="44" rx="4" fill="#1c1d2c" />
      </g>
      {/* Amethyst pixel cluster */}
      <g>
        <rect x="284" y="138" width="16" height="46" fill="#6d5bff" />
        <rect x="300" y="122" width="18" height="64" fill="#8b7aff" />
        <rect x="318" y="148" width="16" height="38" fill="#5b49e8" />
        <rect x="268" y="158" width="16" height="28" fill="#4f3fd4" />
        <rect x="304" y="128" width="6" height="14" fill="#c4bcff" />
        <rect x="288" y="144" width="5" height="10" fill="#b3a8ff" />
      </g>
      <rect x="0" y="0" width="420" height="220" fill="url(#vxFade)" />
    </svg>
  );
}
