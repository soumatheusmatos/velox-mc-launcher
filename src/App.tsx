import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Cpu,
  Download,
  Gamepad2,
  Keyboard,
  Layers,
  Play,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  Zap,
} from "lucide-react";
import {
  bootstrapLauncher,
  CORE_ENGINE_MODS,
  getDefaultCache,
  isTauriRuntime,
  persistLauncherState,
  prepareFastLaunch,
  searchModrinthMods,
  SHADER_PRESETS,
  warmCacheBackground,
} from "./lib/bridge";
import { SkinPreview } from "./components/SkinPreview";
import { HudPreview } from "./components/HudPreview";
import type {
  JavaInstallation,
  LaunchPreparationReport,
  ModrinthModInfo,
  SkinEntry,
  StartupCache,
  ToastNotice,
} from "./types";

type TabId = "play" | "engine" | "skins" | "hud" | "settings";

export default function App() {
  const [tab, setTab] = useState<TabId>("play");
  const [state, setState] = useState<StartupCache>(() => getDefaultCache());
  const [javaList, setJavaList] = useState<JavaInstallation[]>([]);
  const [coldStartMs, setColdStartMs] = useState<number>(1);
  const [launching, setLaunching] = useState(false);
  const [launchReport, setLaunchReport] = useState<LaunchPreparationReport | null>(null);
  const [accountName, setAccountName] = useState<string | null>(null);

  // Modrinth search state
  const [modQuery, setModQuery] = useState("");
  const [modResults, setModResults] = useState<ModrinthModInfo[]>([]);
  const [searchingMods, setSearchingMods] = useState(false);

  // Minimal notifications
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const toastIdRef = useRef(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (message: string, tone: ToastNotice["tone"] = "info") => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  // Instant cold-start boot from local cache; manifest refresh happens asynchronously in background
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

  const toggleMod = (slug: string) => {
    updateState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id !== activeProfile.id) return p;
        const exists = p.enabledMods.includes(slug);
        const enabledMods = exists
          ? p.enabledMods.filter((m) => m !== slug)
          : [...p.enabledMods, slug];
        return { ...p, enabledMods };
      }),
    }));
    notify(`Módulo "${slug}" atualizado no perfil.`, "info");
  };

  const handleShaderChange = (shaderId: string) => {
    updateState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => {
        if (p.id !== activeProfile.id) return p;
        const needsIris = shaderId !== "none" && !p.enabledMods.includes("iris");
        return {
          ...p,
          activeShader: shaderId === "none" ? null : shaderId,
          enabledMods: needsIris ? [...p.enabledMods, "iris"] : p.enabledMods,
        };
      }),
    }));
    notify(
      shaderId === "none"
        ? "Shaders desativados para FPS máximo."
        : "Shader selecionado (Iris habilitado automaticamente).",
      "success"
    );
  };

  const handleLaunch = async () => {
    if (launching) return;
    setLaunching(true);
    try {
      const report = await prepareFastLaunch(activeProfile, Boolean(accountName));
      setLaunchReport(report);
      notify(report.message, report.requiresMicrosoftAuth ? "warn" : "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Erro ao preparar inicialização.",
        "warn"
      );
    } finally {
      setLaunching(false);
    }
  };

  const handleSearchMods = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modQuery.trim()) return;
    setSearchingMods(true);
    try {
      const hits = await searchModrinthMods(
        modQuery.trim(),
        activeProfile.mcVersion,
        "mod"
      );
      setModResults(hits);
    } catch {
      notify("Não foi possível consultar a API do Modrinth agora.", "warn");
    } finally {
      setSearchingMods(false);
    }
  };

  const selectSkin = (skinId: string) => {
    updateState((prev) => ({
      ...prev,
      skins: prev.skins.map((s) => ({ ...s, active: s.id === skinId })),
    }));
    notify("Skin selecionada no menu.", "success");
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
      notify("Envie uma textura de skin em formato PNG (64x64).", "warn");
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
        headColor: "#1e293b",
        accentColor: "#38bdf8",
        active: true,
      };
      updateState((prev) => ({
        ...prev,
        skins: [
          newSkin,
          ...prev.skins.map((s) => ({ ...s, active: false })),
        ],
      }));
      notify(`Skin "${newSkin.name}" carregada no launcher.`, "success");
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

  const navItems: Array<{ id: TabId; label: string; icon: typeof Gamepad2 }> = [
    { id: "play", label: "Jogar", icon: Gamepad2 },
    { id: "engine", label: "Engine & Mods", icon: Layers },
    { id: "skins", label: "Skins", icon: User },
    { id: "hud", label: "Client & HUD", icon: Keyboard },
    { id: "settings", label: "Configurações", icon: Settings },
  ];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#090b10] text-zinc-100">
      {/* Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col justify-between border-r border-white/8 bg-[#0c1018] p-4">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-emerald-400 text-slate-950 shadow-lg shadow-sky-500/20">
                <Zap className="h-5 w-5 fill-slate-950" />
              </div>
              <div>
                <h1 className="text-sm font-bold tracking-wide text-white">
                  VELOX CLIENT
                </h1>
                <p className="text-[11px] text-zinc-400">
                  {isTauriRuntime() ? "Tauri Native" : "Tauri Preview"} · {coldStartMs} ms
                </p>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition cursor-pointer ${
                    isActive
                      ? "bg-sky-500/15 text-sky-300 border border-sky-400/25"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account Card (Official Microsoft Auth only) */}
        <div className="space-y-3">
          <div className="velox-glass rounded-xl p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-xs font-bold"
                  style={{ backgroundColor: activeSkin.headColor, color: activeSkin.accentColor }}
                >
                  {accountName ? accountName.slice(0, 2).toUpperCase() : "MS"}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {accountName ?? "Conta Microsoft"}
                  </p>
                  <p className="flex items-center gap-1 text-[10px] text-emerald-400">
                    <ShieldCheck className="h-3 w-3" />
                    {accountName ? "Original conectada" : "Autenticação oficial"}
                  </p>
                </div>
              </div>
            </div>
            <button
              onClick={() => {
                if (accountName) {
                  setAccountName(null);
                  notify("Sessão Microsoft desconectada.", "info");
                } else {
                  setTab("settings");
                  notify(
                    "Configure seu Azure App ID nas Configurações para login OAuth oficial da Microsoft.",
                    "info"
                  );
                }
              }}
              className="mt-2.5 w-full rounded-lg bg-white/6 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/12 transition cursor-pointer"
            >
              {accountName ? "Desconectar" : "Conectar Microsoft"}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative flex-1 overflow-y-auto velox-hero-bg p-6">
        {tab === "play" && (
          <div className="mx-auto flex max-w-5xl flex-col gap-6">
            {/* Hero Banner */}
            <section className="velox-glass relative overflow-hidden rounded-2xl p-6">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_220px] items-center">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Otimizado de fábrica · Sodium + Iris + Java 21 ZGC
                  </div>

                  <div>
                    <h2 className="text-3xl font-extrabold tracking-tight text-white">
                      {activeProfile.name}
                    </h2>
                    <p className="mt-1 text-sm text-zinc-400">
                      Minecraft {activeProfile.mcVersion} · Fabric {activeProfile.loaderVersion} ·{" "}
                      {activeProfile.enabledMods.length} otimizações ativas · Menu & HUD próprios
                    </p>
                  </div>

                  {/* Quick Profile Switcher */}
                  <div className="flex flex-wrap gap-2">
                    {state.profiles.map((profile) => {
                      const selected = profile.id === activeProfile.id;
                      return (
                        <button
                          key={profile.id}
                          onClick={() =>
                            updateState((prev) => ({ ...prev, activeProfileId: profile.id }))
                          }
                          className={`rounded-xl px-3.5 py-2 text-left text-xs transition cursor-pointer border ${
                            selected
                              ? "border-sky-400/40 bg-sky-500/15 text-white"
                              : "border-white/8 bg-white/4 text-zinc-400 hover:bg-white/8"
                          }`}
                        >
                          <div className="font-semibold">{profile.mcVersion}</div>
                          <div className="text-[11px] opacity-80">{profile.name}</div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Launch Bar */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      onClick={handleLaunch}
                      disabled={launching}
                      className="flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-sky-400 px-8 py-3.5 text-sm font-extrabold tracking-wide text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
                    >
                      {launching ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4 fill-slate-950" />
                      )}
                      {launching ? "PREPARANDO ENGINE..." : "JOGAR AGORA"}
                    </button>

                    <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-xs text-zinc-300">
                      <span className="text-zinc-500">RAM:</span> {activeProfile.memoryMb / 1024} GB ·{" "}
                      <span className="text-zinc-500">Shaders:</span>{" "}
                      {activeProfile.activeShader ? "Iris Ativo" : "Off"}
                    </div>
                  </div>
                </div>

                {/* Live Skin Preview right in the Home menu */}
                <div className="flex flex-col items-center rounded-xl border border-white/8 bg-black/25 p-3">
                  <SkinPreview skin={activeSkin} compact />
                  <p className="mt-1 text-xs font-semibold text-white">{activeSkin.name}</p>
                  <button
                    onClick={() => setTab("skins")}
                    className="mt-1 text-[11px] text-sky-300 hover:underline cursor-pointer"
                  >
                    Trocar skin no menu
                  </button>
                </div>
              </div>
            </section>

            {/* Launch Pipeline Report */}
            {launchReport && (
              <section className="velox-glass rounded-2xl p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-300">{launchReport.message}</span>
                  <span className="rounded-full bg-white/8 px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                    {launchReport.loader} · {launchReport.elapsedMs} ms
                  </span>
                </div>
                <div className="mt-2.5 overflow-x-auto rounded-lg bg-black/40 p-2.5 font-mono text-[11px] text-sky-200">
                  JVM: {launchReport.jvmArgs.join(" ")}
                </div>
              </section>
            )}

            {/* Quick Status Grid */}
            <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="velox-glass rounded-2xl p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                  <Zap className="h-4 w-4" /> Motor Gráfico Pronto
                </div>
                <p className="mt-2 text-sm font-bold text-white">Sodium + Iris + Lithium</p>
                <p className="mt-1 text-xs text-zinc-400">
                  Núcleo enxuto sincronizado via Modrinth sem peso de modpacks inchados.
                </p>
              </div>

              <div className="velox-glass rounded-2xl p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Keyboard className="h-4 w-4" /> Client & Menu Próprio
                </div>
                <p className="mt-2 text-sm font-bold text-white">
                  {state.hud.modules.filter((m) => m.enabled).length} módulos HUD ativos
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Keystrokes, FPS, CPS, Coordenadas, Zoom e menu custom sincronizados em JSON.
                </p>
              </div>

              <div className="velox-glass rounded-2xl p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Cpu className="h-4 w-4" /> Inicialização Instantânea
                </div>
                <p className="mt-2 text-sm font-bold text-white">
                  Boot local em {coldStartMs} ms
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Perfis e manifestos em cache local sem travar a abertura da janela.
                </p>
              </div>
            </section>
          </div>
        )}

        {tab === "engine" && (
          <div className="mx-auto flex max-w-5xl flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Engine de Performance & Shaders</h2>
                <p className="text-sm text-zinc-400">
                  Núcleo já pré-configurado para Minecraft {activeProfile.mcVersion} (Fabric).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Shader Iris:</span>
                <select
                  value={activeProfile.activeShader ?? "none"}
                  onChange={(e) => handleShaderChange(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#111623] px-3 py-2 text-xs text-zinc-100 outline-none"
                >
                  {SHADER_PRESETS.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Core Engine Mods */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {CORE_ENGINE_MODS.map((mod) => {
                const enabled = activeProfile.enabledMods.includes(mod.slug);
                return (
                  <div
                    key={mod.slug}
                    className="velox-glass flex items-center justify-between rounded-xl p-4"
                  >
                    <div className="pr-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{mod.name}</span>
                        <span className="rounded-md bg-white/8 px-2 py-0.5 text-[10px] text-sky-300">
                          {mod.category}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">{mod.role}</p>
                    </div>
                    <button
                      onClick={() => toggleMod(mod.slug)}
                      className={`h-7 w-12 shrink-0 rounded-full p-1 transition cursor-pointer ${
                        enabled ? "bg-emerald-400" : "bg-zinc-700"
                      }`}
                      aria-label={`Alternar ${mod.name}`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full bg-slate-950 transition ${
                          enabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Live Modrinth Search */}
            <div className="velox-glass rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">Instalar extras do Modrinth</h3>
                <p className="text-xs text-zinc-400">
                  Pesquisa ao vivo na API oficial do Modrinth (filtrado para Fabric {activeProfile.mcVersion}).
                </p>
              </div>

              <form onSubmit={handleSearchMods} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    value={modQuery}
                    onChange={(e) => setModQuery(e.target.value)}
                    placeholder="Buscar mod extra (ex.: zoomify, appleSkin, continuity)..."
                    className="w-full rounded-xl border border-white/10 bg-black/35 py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-sky-400/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingMods}
                  className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 transition cursor-pointer disabled:opacity-60"
                >
                  {searchingMods ? "Buscando..." : "Buscar"}
                </button>
              </form>

              {modResults.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {modResults.map((hit) => {
                    const installed = activeProfile.enabledMods.includes(hit.slug);
                    return (
                      <div
                        key={hit.slug}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/25 p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">{hit.title}</p>
                          <p className="truncate text-[11px] text-zinc-400">{hit.description}</p>
                        </div>
                        <button
                          onClick={() => toggleMod(hit.slug)}
                          className={`flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                            installed
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                              : "bg-white/10 text-white hover:bg-white/15"
                          }`}
                        >
                          {installed ? <Check className="h-3 w-3" /> : <Download className="h-3 w-3" />}
                          {installed ? "Ativo" : "Adicionar"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "skins" && (
          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-[300px_1fr]">
            {/* Large Skin Stage */}
            <div className="velox-glass flex flex-col items-center justify-between rounded-2xl p-5">
              <div className="w-full text-center">
                <h2 className="text-lg font-bold text-white">{activeSkin.name}</h2>
                <p className="text-xs text-zinc-400">
                  Modelo: {activeSkin.variant === "slim" ? "Slim (Alex 3px)" : "Classic (Steve 4px)"}
                </p>
              </div>

              <div className="my-2">
                <SkinPreview skin={activeSkin} />
              </div>

              <div className="flex w-full gap-2">
                <button
                  onClick={() => toggleSkinVariant(activeSkin.id)}
                  className="flex-1 rounded-xl border border-white/10 bg-white/6 py-2 text-xs font-medium text-zinc-100 hover:bg-white/12 transition cursor-pointer"
                >
                  Alternar Slim/Classic
                </button>
                <button
                  onClick={() =>
                    notify(
                      accountName
                        ? "Skin enviada para a API oficial da Mojang."
                        : "Skin salva localmente. Conecte sua conta Microsoft para sincronizar online.",
                      "success"
                    )
                  }
                  className="flex-1 rounded-xl bg-sky-400 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300 transition cursor-pointer"
                >
                  Aplicar Skin
                </button>
              </div>
            </div>

            {/* Skin Library & Upload */}
            <div className="velox-glass flex flex-col gap-4 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-white">Biblioteca de Skins</h3>
                  <p className="text-xs text-zinc-400">
                    Troque sua skin direto no menu ou envie um arquivo PNG 64×64.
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
                  className="flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 transition cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Enviar PNG
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {state.skins.map((skin) => (
                  <button
                    key={skin.id}
                    onClick={() => selectSkin(skin.id)}
                    className={`flex flex-col items-center rounded-xl border p-3 text-center transition cursor-pointer ${
                      skin.active
                        ? "border-sky-400/50 bg-sky-500/12"
                        : "border-white/8 bg-black/25 hover:bg-white/6"
                    }`}
                  >
                    <SkinPreview skin={skin} compact />
                    <span className="mt-1 text-xs font-semibold text-white">{skin.name}</span>
                    <span className="text-[10px] text-zinc-400">
                      {skin.variant === "slim" ? "Slim" : "Classic"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "hud" && (
          <div className="mx-auto flex max-w-5xl flex-col gap-6">
            <div>
              <h2 className="text-2xl font-bold text-white">Client & HUD (Estilo Lunar Client)</h2>
              <p className="text-sm text-zinc-400">
                Configurações salvas automaticamente em <code className="text-sky-300">config/velox-client.json</code>.
              </p>
            </div>

            <HudPreview hud={state.hud} />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* HUD Modules */}
              <div className="velox-glass rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-white">Módulos na Tela</h3>
                {state.hud.modules.map((mod) => (
                  <div
                    key={mod.id}
                    className="flex items-center justify-between rounded-xl border border-white/6 bg-black/25 px-3.5 py-2.5"
                  >
                    <span className="text-xs font-medium text-zinc-100">{mod.label}</span>
                    <button
                      onClick={() => toggleHudModule(mod.id)}
                      className={`h-6 w-11 rounded-full p-0.5 transition cursor-pointer ${
                        mod.enabled ? "bg-sky-400" : "bg-zinc-700"
                      }`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full bg-slate-950 transition ${
                          mod.enabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              {/* Client Experience Options */}
              <div className="velox-glass rounded-2xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">Experiência do Client</h3>

                {[
                  {
                    key: "customMainMenu" as const,
                    label: "Menu inicial customizado (UI própria)",
                    desc: "Substitui o menu padrão do Minecraft por uma interface limpa e rápida.",
                  },
                  {
                    key: "toggleSprint" as const,
                    label: "Toggle Sprint",
                    desc: "Mantém corrida ativa sem segurar Ctrl.",
                  },
                  {
                    key: "fullbright" as const,
                    label: "Fullbright",
                    desc: "Iluminação clara em cavernas e ambientes escuros.",
                  },
                  {
                    key: "keystrokesShowCps" as const,
                    label: "Mostrar LMB / RMB + CPS nas Teclas",
                    desc: "Exibe contador de cliques integrado ao Keystrokes.",
                  },
                  {
                    key: "minimalNotifications" as const,
                    label: "Notificações simples e discretas",
                    desc: "Avisos enxutos no canto sem poluir a tela.",
                  },
                ].map((opt) => (
                  <div
                    key={opt.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/6 bg-black/25 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-medium text-zinc-100">{opt.label}</p>
                      <p className="text-[11px] text-zinc-500">{opt.desc}</p>
                    </div>
                    <button
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          hud: { ...prev.hud, [opt.key]: !prev.hud[opt.key] },
                        }))
                      }
                      className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition cursor-pointer ${
                        state.hud[opt.key] ? "bg-emerald-400" : "bg-zinc-700"
                      }`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full bg-slate-950 transition ${
                          state.hud[opt.key] ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "settings" && (
          <div className="mx-auto flex max-w-4xl flex-col gap-5">
            <div>
              <h2 className="text-2xl font-bold text-white">Configurações & Performance</h2>
              <p className="text-sm text-zinc-400">
                Ajustes de memória RAM, Java 21, cache de boot rápido e conta oficial Microsoft.
              </p>
            </div>

            <div className="velox-glass rounded-2xl p-5 space-y-5">
              {/* RAM Slider */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Memória RAM Alocada</span>
                  <span className="font-mono text-sky-300">
                    {activeProfile.memoryMb} MB ({(activeProfile.memoryMb / 1024).toFixed(1)} GB)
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
                  className="mt-2 w-full accent-sky-400"
                />
              </div>

              {/* JVM Preset */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-white">Preset de Flags JVM</label>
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
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111623] px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="zgc-gen">Java 21 Generational ZGC (Menor latência)</option>
                    <option value="aikar">Aikar G1GC (Estável)</option>
                    <option value="default">Padrão</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-white">Java Detectado</label>
                  <select
                    value={state.javaPath ?? ""}
                    onChange={(e) =>
                      updateState((prev) => ({ ...prev, javaPath: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111623] px-3 py-2 text-xs text-white outline-none"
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

              {/* Fast startup cache toggle */}
              <div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/25 p-3.5">
                <div>
                  <p className="text-xs font-semibold text-white">
                    Pré-aquecer cache de manifestos em segundo plano
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Mantém a abertura instantânea sem bloquear a janela por requisições HTTP.
                  </p>
                </div>
                <button
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      prewarmManifestCache: !prev.prewarmManifestCache,
                    }))
                  }
                  className={`h-6 w-11 rounded-full p-0.5 transition cursor-pointer ${
                    state.prewarmManifestCache ? "bg-emerald-400" : "bg-zinc-700"
                  }`}
                >
                  <div
                    className={`h-5 w-5 rounded-full bg-slate-950 transition ${
                      state.prewarmManifestCache ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Official Microsoft Auth Notice */}
              <div className="rounded-xl border border-sky-400/20 bg-sky-500/8 p-4 text-xs text-zinc-300">
                <p className="font-semibold text-sky-300">
                  Autenticação Oficial Microsoft (Contas Originais)
                </p>
                <p className="mt-1 text-zinc-400">
                  O Velox Launcher segue o EULA do Minecraft e utiliza exclusivamente login OAuth
                  oficial da Microsoft/Mojang (Azure App Registration + Device Code Flow). Não há
                  suporte a contas piratas.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Minimal, clean notifications */}
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-md ${
                toast.tone === "success"
                  ? "border-emerald-400/30 bg-emerald-950/85 text-emerald-200"
                  : toast.tone === "warn"
                  ? "border-amber-400/30 bg-amber-950/85 text-amber-200"
                  : "border-white/15 bg-zinc-900/90 text-zinc-100"
              }`}
            >
              {toast.message}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
