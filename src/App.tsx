import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
} from "lucide-react";
import {
  applyUpdate,
  bootstrapLauncher,
  checkUpdates,
  CORE_ENGINE_MODS,
  DEFAULT_AZURE_CLIENT_ID,
  deleteAccount,
  detectBedrockEdition,
  detectJavaInstallations,
  formatErr,
  getDefaultCache,
  getMinecraftVersions,
  installShaderNow,
  launchBedrockEdition,
  listInstalledShaders,
  listenGameExited,
  listenGameLog,
  listenLaunchProgress,
  listenUpdateProgress,
  openBedrockFolder,
  openExternalUrl,
  openInstanceFolder,
  persistLauncherState,
  prepareFastLaunch,
  refreshMicrosoftSession,
  removeShader,
  searchModrinthMods,
  selectAccount,
  setActiveShaderFile,
  setDiscordRpcEnabled,
  setWindowMinimized,
  SHADER_PRESETS,
  uploadMicrosoftSkin,
  warmCacheBackground,
} from "./lib/bridge";
import { AuthModal, MicrosoftMark } from "./components/AuthModal";
import { AuthScreen } from "./components/AuthScreen";
import { AccountsView } from "./components/AccountsView";
import { SkinPreview } from "./components/SkinPreview";
import { HudPreview } from "./components/HudPreview";
import {
  PixelCraftingIcon,
  PixelCreeperBadge,
  PixelGearIcon,
  PixelGrassIcon,
  PixelHudIcon,
  PixelPortalIcon,
  PixelSkinHeadIcon,
  PixelStoneIcon,
  PixelVeloxCrest,
  VeloxWordmark,
} from "./components/PixelIcons";
import type {
  AccountsStore,
  BedrockStatus,
  HudModuleConfig,
  JavaInstallation,
  LaunchPreparationReport,
  MinecraftVersionInfo,
  ModCategory,
  ModrinthModInfo,
  SkinEntry,
  StartupCache,
  StoredAccount,
  ToastNotice,
  UpdateCheckResult,
  UpdateProgressEvent,
} from "./types";

type TabId =
  | "home"
  | "versions"
  | "accounts"
  | "mods"
  | "skins"
  | "hud"
  | "settings";
type ModSubTab = "core" | "browse" | "shaders";

const CATEGORIES: ModCategory[] = [
  "Todos",
  "Motor Gráfico",
  "Shaders",
  "Performance",
  "Interface",
];

const HUD_COLOR_SWATCHES = [
  "#8a3dff",
  "#38b33a",
  "#38bdf8",
  "#fbbf24",
  "#f43f5e",
  "#ffffff",
];

const NEWS_CARDS = [
  {
    id: "auth",
    tag: "v0.7.0",
    tagBg: "bg-[#8a3dff] text-white",
    date: "Novo",
    title: "Auto-Update Silencioso + Minecraft Bedrock Edition",
    summary:
      "Atualização em segundo plano sem janela de desinstalação, alternador Java/Bedrock na barra lateral e controle de janela ao jogar.",
    accent: "#8a3dff",
  },
  {
    id: "engine",
    tag: "SHADERS",
    tagBg: "bg-[#38b33a] text-white",
    date: "Iris",
    title: "Download Instantâneo de Shaders do Modrinth",
    summary:
      "Explore, baixe, ative ou remova shaders Iris direto da instância sem precisar abrir o jogo primeiro.",
    accent: "#38b33a",
  },
  {
    id: "client",
    tag: "CLIENT",
    tagBg: "bg-[#4f46e5] text-white",
    date: "HUD",
    title: "Console ao Vivo, Skins Oficiais & HUD Editável",
    summary:
      "Logs em tempo real do Minecraft, envio oficial de skins para a Mojang e editor livre de HUD com restauração rápida.",
    accent: "#a96cff",
  },
];

export default function App() {
  const [edition, setEdition] = useState<"java" | "bedrock">("java");
  const [tab, setTab] = useState<TabId>("home");
  const [state, setState] = useState<StartupCache>(() => getDefaultCache());
  const [accountsStore, setAccountsStore] = useState<AccountsStore>({
    activeAccountId: null,
    accounts: [],
  });
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const guestBypassedRef = useRef(false);
  const closeOnLaunchRef = useRef(false);

  const [javaList, setJavaList] = useState<JavaInstallation[]>([]);
  const [coldStartMs, setColdStartMs] = useState<number>(1);
  const [appVersion, setAppVersion] = useState<string>("0.7.1");
  const [launching, setLaunching] = useState(false);
  const [launchStage, setLaunchStage] = useState<string | null>(null);
  const [launchReport, setLaunchReport] =
    useState<LaunchPreparationReport | null>(null);
  const [runningGame, setRunningGame] = useState<{
    profileId: string;
    pid: number;
  } | null>(null);
  const [gameLogs, setGameLogs] = useState<string[]>([]);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleCopied, setConsoleCopied] = useState(false);
  const [uploadingSkin, setUploadingSkin] = useState(false);
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"microsoft" | "offline">(
    "microsoft"
  );

  // Bedrock Edition state
  const [bedrockStatus, setBedrockStatus] = useState<BedrockStatus | null>(
    null
  );
  const [checkingBedrock, setCheckingBedrock] = useState(false);
  const [launchingBedrock, setLaunchingBedrock] = useState(false);

  // Auto-updater state (GitHub Releases silent in-place updater)
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] =
    useState<UpdateProgressEvent | null>(null);
  const [showClientId, setShowClientId] = useState(false);

  // HUD editor selected module
  const [selectedHudId, setSelectedHudId] = useState<string | null>("keystrokes");

  // Full Minecraft versions catalog from Mojang manifest
  const [mcVersions, setMcVersions] = useState<MinecraftVersionInfo[]>([]);
  const [versionSearch, setVersionSearch] = useState("");
  const [includeSnapshots, setIncludeSnapshots] = useState(false);
  const [newProfileVersion, setNewProfileVersion] = useState("1.21.4");
  const [newProfileLoader, setNewProfileLoader] = useState<"fabric" | "vanilla">("fabric");
  const [newProfileName, setNewProfileName] = useState("");

  // Mods & Shaders Explorer + Instant Instance Shader Manager
  const [modSubTab, setModSubTab] = useState<ModSubTab>("core");
  const [selectedCategory, setSelectedCategory] =
    useState<ModCategory>("Todos");
  const [modQuery, setModQuery] = useState("");
  const [modResults, setModResults] = useState<ModrinthModInfo[]>([]);
  const [shaderResults, setShaderResults] = useState<ModrinthModInfo[]>([]);
  const [searchingMods, setSearchingMods] = useState(false);
  const [installedShaders, setInstalledShaders] = useState<string[]>([]);
  const [activeShaderFile, setActiveShaderFileState] = useState<string | null>(
    null
  );
  const [installingShaderSlug, setInstallingShaderSlug] = useState<
    string | null
  >(null);
  const fetchedModsVersionRef = useRef<string | null>(null);
  const fetchedShadersVersionRef = useRef<string | null>(null);

  // Minimal notifications (never uses browser alerts)
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const toastIdRef = useRef(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const consoleEndRef = useRef<HTMLDivElement | null>(null);

  const notify = (message: string, tone: ToastNotice["tone"] = "info") => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  useEffect(() => {
    let active = true;
    bootstrapLauncher().then((payload) => {
      if (!active) return;
      setState(payload.state);
      setAccountsStore(payload.accounts);
      setJavaList(payload.javaInstallations);
      setColdStartMs(payload.coldStartMs);
      setAppVersion(payload.appVersion || "0.7.1");
      if (payload.accounts.accounts.length === 0 && !guestBypassedRef.current) {
        setShowAuthScreen(true);
      }
      // Async background Java detection (never blocks initial render or startup)
      void detectJavaInstallations()
        .then((detected) => {
          if (!active) return;
          setJavaList(detected);
          if (
            detected.length > 0 &&
            (!payload.state.javaPath || !payload.state.javaPath.trim())
          ) {
            setState((prev) => {
              if (prev.javaPath && prev.javaPath.trim()) return prev;
              const next = { ...prev, javaPath: detected[0].path };
              void persistLauncherState(next);
              return next;
            });
          }
        })
        .catch(() => {});
      if (payload.state.prewarmManifestCache) {
        void warmCacheBackground();
      }
      // Silent background GitHub Releases update check (never slows down startup)
      void checkUpdates()
        .then((res) => {
          if (active) setUpdateInfo(res);
        })
        .catch(() => {});
      // Background non-blocking Bedrock Edition detection
      void detectBedrockEdition()
        .then((res) => {
          if (active) setBedrockStatus(res);
        })
        .catch(() => {});
    });

    let unlistenProgress: (() => void) | null = null;
    void listenLaunchProgress((stage) => {
      if (active) setLaunchStage(stage);
    }).then((fn) => {
      unlistenProgress = fn;
    });

    let unlistenUpdateProgress: (() => void) | null = null;
    void listenUpdateProgress((ev) => {
      if (active) setUpdateProgress(ev);
    }).then((fn) => {
      unlistenUpdateProgress = fn;
    });

    let unlistenGameLog: (() => void) | null = null;
    void listenGameLog((ev) => {
      if (!active) return;
      setGameLogs((prev) => [...prev.slice(-149), ev.line]);
    }).then((fn) => {
      unlistenGameLog = fn;
    });

    let unlistenGameExited: (() => void) | null = null;
    void listenGameExited((ev) => {
      if (!active) return;
      setRunningGame((prev) =>
        prev && prev.pid !== ev.pid && prev.profileId !== ev.profileId
          ? prev
          : null
      );
      if (closeOnLaunchRef.current) {
        void setWindowMinimized(false);
      }
      const codeLabel =
        ev.exitCode !== null && ev.exitCode !== undefined
          ? ` (código ${ev.exitCode})`
          : "";
      setGameLogs((prev) => [
        ...prev.slice(-149),
        `[Velox] Minecraft encerrado${codeLabel}.`,
      ]);
      notify(
        ev.exitCode && ev.exitCode !== 0
          ? `Minecraft encerrado com código ${ev.exitCode}. Confira o Console do Jogo.`
          : "Minecraft encerrado.",
        ev.exitCode && ev.exitCode !== 0 ? "warn" : "info"
      );
    }).then((fn) => {
      unlistenGameExited = fn;
    });

    return () => {
      active = false;
      if (unlistenProgress) unlistenProgress();
      if (unlistenUpdateProgress) unlistenUpdateProgress();
      if (unlistenGameLog) unlistenGameLog();
      if (unlistenGameExited) unlistenGameExited();
    };
  }, []);

  useEffect(() => {
    closeOnLaunchRef.current = state.closeOnLaunch;
  }, [state.closeOnLaunch]);

  useEffect(() => {
    if (consoleOpen) {
      consoleEndRef.current?.scrollIntoView({ behavior: "auto" });
    }
  }, [gameLogs, consoleOpen]);

  useEffect(() => {
    let active = true;
    void getMinecraftVersions(includeSnapshots).then((list) => {
      if (!active || list.length === 0) return;
      setMcVersions(list);
      if (!list.some((v) => v.id === newProfileVersion)) {
        setNewProfileVersion(list[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, [includeSnapshots]);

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

  // Refresh installed shaderpacks whenever Mods tab or active profile changes
  useEffect(() => {
    if (tab !== "mods") return;
    let active = true;
    void listInstalledShaders(activeProfile.id)
      .then((list) => {
        if (active) setInstalledShaders(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tab, activeProfile.id]);

  // Auto-fetch popular Fabric mods & Iris shaders when entering those sub-tabs
  useEffect(() => {
    if (tab !== "mods") return;
    if (
      modSubTab === "browse" &&
      fetchedModsVersionRef.current !== activeProfile.mcVersion
    ) {
      fetchedModsVersionRef.current = activeProfile.mcVersion;
      void runModrinthSearch("", "mod");
    } else if (
      modSubTab === "shaders" &&
      fetchedShadersVersionRef.current !== activeProfile.mcVersion
    ) {
      fetchedShadersVersionRef.current = activeProfile.mcVersion;
      void runModrinthSearch("", "shader");
    }
  }, [tab, modSubTab, activeProfile.mcVersion]);

  const activeAccount = useMemo(
    () =>
      accountsStore.accounts.find(
        (a) => a.id === accountsStore.activeAccountId
      ) ?? null,
    [accountsStore]
  );

  const activeSkin = useMemo(() => {
    const selected = state.skins.find((s) => s.active) ?? state.skins[0];
    if (
      activeAccount?.kind === "microsoft" &&
      activeAccount.skinUrl &&
      !selected.textureDataUrl
    ) {
      return {
        ...selected,
        name: `${activeAccount.username} (Oficial)`,
        variant: activeAccount.skinVariant ?? selected.variant,
        textureDataUrl: activeAccount.skinUrl,
      };
    }
    return selected;
  }, [state.skins, activeAccount]);

  const filteredMcVersions = useMemo(() => {
    const q = versionSearch.trim().toLowerCase();
    if (!q) return mcVersions;
    return mcVersions.filter((v) => v.id.toLowerCase().includes(q));
  }, [mcVersions, versionSearch]);

  useEffect(() => {
    if (
      filteredMcVersions.length > 0 &&
      !filteredMcVersions.some((v) => v.id === newProfileVersion)
    ) {
      const nextVer = filteredMcVersions[0];
      setNewProfileVersion(nextVer.id);
      if (!nextVer.fabricSupported) {
        setNewProfileLoader("vanilla");
      }
    }
  }, [filteredMcVersions, newProfileVersion]);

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

  const openAuthModal = (mode: "microsoft" | "offline") => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
    setAccountMenuOpen(false);
  };

  const syncImportedSkin = (account?: StoredAccount) => {
    if (!account?.skinUrl) return;
    const skinId = `ms-skin-${account.uuid}`;
    updateState((prev) => {
      const imported: SkinEntry = {
        id: skinId,
        name: `${account.username} (Oficial)`,
        variant: account.skinVariant ?? "classic",
        textureDataUrl: account.skinUrl,
        headColor: "#1b1c29",
        accentColor: "#8a3dff",
        active: true,
      };
      const others = prev.skins
        .filter((s) => s.id !== skinId)
        .map((s) => ({ ...s, active: false }));
      return { ...prev, skins: [imported, ...others] };
    });
  };

  const handleAccountsChanged = (
    store: AccountsStore,
    latestAccount?: StoredAccount
  ) => {
    setAccountsStore(store);
    const active =
      latestAccount ??
      store.accounts.find((a) => a.id === store.activeAccountId);
    if (active) {
      if (active.kind === "microsoft" && active.skinUrl) {
        syncImportedSkin(active);
      }
      notify(
        active.kind === "microsoft"
          ? `Conta Microsoft ${active.username} conectada com licença verificada.`
          : `Perfil offline "${active.username}" ativo.`,
        "success"
      );
    }
  };

  const handleSelectAccount = async (accountId: string) => {
    try {
      const store = await selectAccount(accountId);
      setAccountsStore(store);
      setAccountMenuOpen(false);
      const chosen = store.accounts.find((a) => a.id === accountId);
      if (chosen) notify(`Perfil ativo: ${chosen.username}`, "info");
    } catch (err) {
      notify(formatErr(err, "Erro ao alternar conta."), "warn");
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    try {
      const store = await deleteAccount(accountId);
      setAccountsStore(store);
      notify("Conta removida.", "info");
    } catch (err) {
      notify(formatErr(err, "Erro ao remover conta."), "warn");
    }
  };

  const handleRefreshMicrosoft = async (accountId: string) => {
    try {
      const res = await refreshMicrosoftSession(state.azureClientId, accountId);
      setAccountsStore(res.store);
      syncImportedSkin(res.account);
      notify(`Sessão de ${res.account.username} renovada.`, "success");
    } catch (err) {
      notify(formatErr(err, "Falha ao renovar sessão."), "warn");
    }
  };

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

  const handleShaderChange = async (shaderId: string) => {
    if (shaderId === "none") {
      await handleSelectShaderFile(null);
      return;
    }
    await handleInstallShaderNow(shaderId);
  };

  const handleInstallShaderNow = async (slug: string) => {
    if (installingShaderSlug) return;
    setInstallingShaderSlug(slug);
    try {
      const res = await installShaderNow(
        activeProfile.id,
        slug,
        activeProfile.mcVersion
      );
      setActiveShaderFileState(res.filename);
      updateState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => {
          if (p.id !== activeProfile.id) return p;
          const needsIris = !p.enabledMods.includes("iris");
          return {
            ...p,
            activeShader: slug,
            enabledMods: needsIris ? [...p.enabledMods, "iris"] : p.enabledMods,
          };
        }),
      }));
      const refreshed = await listInstalledShaders(activeProfile.id).catch(
        () => installedShaders
      );
      setInstalledShaders(refreshed);
      notify(
        `Shader "${res.filename}" baixado e ativado no Iris!`,
        "success"
      );
    } catch (err) {
      notify(formatErr(err, "Falha ao baixar e ativar shader."), "warn");
    } finally {
      setInstallingShaderSlug(null);
    }
  };

  const handleSelectShaderFile = async (filename: string | null) => {
    try {
      await setActiveShaderFile(activeProfile.id, filename);
      setActiveShaderFileState(filename);
      updateState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => {
          if (p.id !== activeProfile.id) return p;
          if (!filename) {
            return { ...p, activeShader: null };
          }
          const needsIris = !p.enabledMods.includes("iris");
          return {
            ...p,
            activeShader: filename,
            enabledMods: needsIris ? [...p.enabledMods, "iris"] : p.enabledMods,
          };
        }),
      }));
      notify(
        filename
          ? `Shader "${filename}" ativado no Iris.`
          : "Shaders desativados (FPS Máximo).",
        "success"
      );
    } catch (err) {
      notify(formatErr(err, "Falha ao alterar shader ativo."), "warn");
    }
  };

  const handleRemoveShader = async (filename: string) => {
    try {
      await removeShader(activeProfile.id, filename);
      const refreshed = await listInstalledShaders(activeProfile.id).catch(
        () => installedShaders.filter((f) => f !== filename)
      );
      setInstalledShaders(refreshed);
      if (
        activeShaderFile === filename ||
        activeProfile.activeShader === filename
      ) {
        setActiveShaderFileState(null);
        updateState((prev) => ({
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === activeProfile.id ? { ...p, activeShader: null } : p
          ),
        }));
      }
      notify(`Shader "${filename}" removido.`, "info");
    } catch (err) {
      notify(formatErr(err, "Falha ao remover shader."), "warn");
    }
  };

  const handleRefreshBedrock = async () => {
    setCheckingBedrock(true);
    try {
      const res = await detectBedrockEdition();
      setBedrockStatus(res);
      notify(
        res.installed
          ? `Minecraft Bedrock detectado (v${res.version ?? "Windows"}).`
          : "Minecraft Bedrock não foi encontrado neste PC.",
        res.installed ? "success" : "info"
      );
    } catch (err) {
      notify(formatErr(err, "Falha ao verificar Minecraft Bedrock."), "warn");
    } finally {
      setCheckingBedrock(false);
    }
  };

  const handleLaunchBedrock = async () => {
    if (launchingBedrock) return;
    setLaunchingBedrock(true);
    try {
      const msg = await launchBedrockEdition();
      if (state.closeOnLaunch) {
        void setWindowMinimized(true);
      }
      notify(msg || "Minecraft: Bedrock Edition iniciado!", "success");
    } catch (err) {
      notify(
        formatErr(err, "Erro ao iniciar Minecraft: Bedrock Edition."),
        "warn"
      );
    } finally {
      setLaunchingBedrock(false);
    }
  };

  const handleOpenBedrockFolder = async () => {
    try {
      await openBedrockFolder();
    } catch (err) {
      notify(formatErr(err, "Erro ao abrir pasta com.mojang."), "warn");
    }
  };

  const handleResetHudPositions = () => {
    const defaults = getDefaultCache().hud.modules;
    updateState((prev) => ({
      ...prev,
      hud: {
        ...prev.hud,
        modules: defaults,
      },
    }));
    notify("Posições padrão do HUD restauradas.", "success");
  };

  const handleLaunch = async () => {
    if (launching) return;
    setLaunching(true);
    setLaunchStage("Preparando engine e verificando cache...");
    setGameLogs((prev) => [
      ...prev.slice(-149),
      `[Velox] Preparando ${activeProfile.name} (MC ${activeProfile.mcVersion})...`,
    ]);
    try {
      const report = await prepareFastLaunch(
        activeProfile,
        accountsStore.activeAccountId,
        state.azureClientId,
        state.javaPath
      );
      setLaunchReport(report);
      if (report.launchedPid) {
        setRunningGame({
          profileId: activeProfile.id,
          pid: report.launchedPid,
        });
        setGameLogs((prev) => [
          ...prev.slice(-149),
          `[Velox] Minecraft iniciado (PID ${report.launchedPid}).`,
        ]);
        if (state.closeOnLaunch) {
          void setWindowMinimized(true);
        }
      }
      notify(report.message, report.readyToLaunch ? "success" : "warn");
      if (report.authMode === "none") {
        setShowAuthScreen(true);
      }
    } catch (err) {
      const msg = formatErr(err, "Erro ao iniciar o Minecraft.");
      setGameLogs((prev) => [...prev.slice(-149), `[Velox] ERRO: ${msg}`]);
      notify(msg, "warn");
    } finally {
      setLaunching(false);
      setLaunchStage(null);
    }
  };

  const handleOpenInstanceFolder = async () => {
    try {
      await openInstanceFolder(activeProfile.id);
    } catch (err) {
      notify(formatErr(err, "Erro ao abrir pasta da instância."), "warn");
    }
  };

  const handleCopyLogs = async () => {
    if (gameLogs.length === 0) return;
    try {
      await navigator.clipboard.writeText(gameLogs.join("\n"));
      setConsoleCopied(true);
      window.setTimeout(() => setConsoleCopied(false), 1800);
    } catch (err) {
      notify(formatErr(err, "Falha ao copiar logs."), "warn");
    }
  };

  const handleDeleteProfile = (profileId: string) => {
    if (state.profiles.length <= 1) return;
    const target = state.profiles.find((p) => p.id === profileId);
    updateState((prev) => {
      const remaining = prev.profiles.filter((p) => p.id !== profileId);
      if (remaining.length === 0) return prev;
      return {
        ...prev,
        activeProfileId:
          prev.activeProfileId === profileId
            ? remaining[0].id
            : prev.activeProfileId,
        profiles: remaining,
      };
    });
    if (target) {
      notify(`Perfil "${target.name}" removido.`, "info");
    }
  };

  const handleApplySkin = async () => {
    if (uploadingSkin) return;
    if (
      activeAccount?.kind === "microsoft" &&
      activeSkin.textureDataUrl?.startsWith("data:image/png;base64,")
    ) {
      setUploadingSkin(true);
      try {
        const pngBase64 = activeSkin.textureDataUrl.replace(
          /^data:image\/png;base64,/,
          ""
        );
        const updatedStore = await uploadMicrosoftSkin(
          state.azureClientId,
          activeAccount.id,
          activeSkin.variant,
          pngBase64
        );
        setAccountsStore(updatedStore);
        notify("Skin enviada e aplicada na sua conta Microsoft!", "success");
      } catch (err) {
        notify(formatErr(err, "Falha ao enviar skin para a Mojang."), "warn");
      } finally {
        setUploadingSkin(false);
      }
      return;
    }

    notify(
      activeAccount?.kind === "microsoft"
        ? "Skin salva para sua conta oficial."
        : "Skin aplicada localmente.",
      "success"
    );
  };

  const handleCheckUpdatesNow = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkUpdates();
      setUpdateInfo(res);
      notify(
        res.updateAvailable
          ? `Nova versão v${res.latestVersion} disponível!`
          : `Você já está na versão mais recente (v${res.currentVersion}).`,
        res.updateAvailable ? "success" : "info"
      );
    } catch (err) {
      notify(formatErr(err, "Falha ao checar atualizações."), "warn");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    if (!updateInfo?.downloadUrl || applyingUpdate) return;
    setApplyingUpdate(true);
    setUpdateProgress(null);
    notify(
      "Baixando atualização silenciosa do GitHub Releases (sem janela de desinstalação)...",
      "info"
    );
    try {
      const msg = await applyUpdate(
        updateInfo.downloadUrl,
        updateInfo.assetName ?? "velox-mc-launcher.exe"
      );
      notify(msg, "success");
    } catch (err) {
      notify(formatErr(err, "Erro ao aplicar atualização."), "warn");
      setApplyingUpdate(false);
      setUpdateProgress(null);
    }
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const versionMeta = mcVersions.find((v) => v.id === newProfileVersion);
    const effectiveLoader =
      newProfileLoader === "fabric" && versionMeta?.fabricSupported !== false
        ? "fabric"
        : "vanilla";
    const label =
      newProfileName.trim() ||
      (effectiveLoader === "fabric"
        ? `Velox ${newProfileVersion}`
        : `Vanilla ${newProfileVersion}`);
    const id = `${effectiveLoader}-${newProfileVersion}-${Date.now().toString().slice(-4)}`;
    updateState((prev) => ({
      ...prev,
      activeProfileId: id,
      profiles: [
        ...prev.profiles,
        {
          id,
          name: label,
          mcVersion: newProfileVersion,
          loader: effectiveLoader,
          loaderVersion: effectiveLoader === "fabric" ? "latest" : "vanilla",
          memoryMb: 4096,
          jvmPreset: "zgc-gen",
          enabledMods:
            effectiveLoader === "fabric"
              ? [
                  "fabric-api",
                  "sodium",
                  "iris",
                  "lithium",
                  "ferrite-core",
                  "immediatelyfast",
                  "entityculling",
                ]
              : [],
          activeShader: null,
          lastPlayed: null,
        },
      ],
    }));
    setNewProfileName("");
    notify(
      `Perfil "${label}" (${newProfileVersion} · ${effectiveLoader.toUpperCase()}) criado!`,
      "success"
    );
  };

  const updateHudModuleProps = (
    id: string,
    patch: Partial<Pick<HudModuleConfig, "x" | "y" | "scale" | "accentColor">>
  ) => {
    updateState((prev) => ({
      ...prev,
      hud: {
        ...prev.hud,
        modules: prev.hud.modules.map((m) =>
          m.id === id ? { ...m, ...patch } : m
        ),
      },
    }));
  };

  const runModrinthSearch = async (
    queryText: string,
    kind: "mod" | "shader" = "mod"
  ) => {
    const q = queryText.trim();
    setSearchingMods(true);
    try {
      const hits = await searchModrinthMods(q, activeProfile.mcVersion, kind);
      if (kind === "shader") {
        setShaderResults(hits);
      } else {
        setModSubTab("browse");
        setModResults(hits);
      }
    } catch (err) {
      notify(formatErr(err, "Falha ao consultar a API do Modrinth."), "warn");
    } finally {
      setSearchingMods(false);
    }
  };

  const selectSkin = (skinId: string) => {
    updateState((prev) => ({
      ...prev,
      skins: prev.skins.map((s) => ({ ...s, active: s.id === skinId })),
    }));
    notify("Skin aplicada.", "success");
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
        accentColor: "#8a3dff",
        active: true,
      };
      updateState((prev) => ({
        ...prev,
        skins: [newSkin, ...prev.skins.map((s) => ({ ...s, active: false }))],
      }));
      notify(`Skin "${newSkin.name}" carregada.`, "success");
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

  const rootClass = state.reduceAnimations ? "vx-no-anim" : "";

  if (showAuthScreen) {
    return (
      <div className={rootClass}>
        <AuthScreen
          accountsStore={accountsStore}
          activeSkin={activeSkin}
          azureClientId={state.azureClientId}
          reduceAnimations={state.reduceAnimations}
          onSaveClientId={(azureClientId) =>
            updateState((prev) => ({ ...prev, azureClientId }))
          }
          onAccountsChanged={handleAccountsChanged}
          onUploadLocalSkin={handleSkinUpload}
          onSelectExistingAccount={handleSelectAccount}
          onContinueWithoutAccount={() => {
            guestBypassedRef.current = true;
            setShowAuthScreen(false);
          }}
          onEnterLauncher={() => {
            guestBypassedRef.current = true;
            setShowAuthScreen(false);
          }}
        />
      </div>
    );
  }

  const navItems: Array<{
    id: TabId;
    label: string;
    icon: ReactNode;
  }> = [
    { id: "home", label: "Início", icon: <PixelGrassIcon className="h-5 w-5" /> },
    { id: "versions", label: "Versões", icon: <PixelStoneIcon className="h-5 w-5" /> },
    { id: "mods", label: "Mods & Shaders", icon: <PixelCraftingIcon className="h-5 w-5" /> },
    { id: "skins", label: "Skins", icon: <PixelSkinHeadIcon className="h-5 w-5" /> },
    { id: "accounts", label: "Contas", icon: <PixelPortalIcon className="h-5 w-5" /> },
    { id: "hud", label: "Client & HUD", icon: <PixelHudIcon className="h-5 w-5" /> },
    { id: "settings", label: "Configurações", icon: <PixelGearIcon className="h-5 w-5" /> },
  ];

  return (
    <div
      className={`${rootClass} flex h-screen w-screen overflow-hidden bg-[#1a1a20] text-[#e0e0e0]`}
    >
      {/* Left Minecraft Stone Sidebar */}
      <aside className="mc-obsidian-bg flex w-56 shrink-0 flex-col justify-between border-r-2 border-[#0c0c11] p-3">
        <div className="space-y-3">
          {/* Velox MC Top Brand */}
          <div className="flex items-center gap-2.5 border-b-2 border-[#262433] px-1 pb-3">
            <PixelVeloxCrest className="h-8 w-8 shrink-0" />
            <div>
              <p className="mc-font text-base font-black leading-none text-white">
                VELOX MC
              </p>
              <p className="mt-0.5 text-[10px] font-bold tracking-[0.2em] text-[#b482ff]">
                LAUNCHER
              </p>
            </div>
          </div>

          {/* Account Block at Top of Sidebar (inspired by Image 2 mockup) */}
          <div className="relative">
            <button
              onClick={() => setAccountMenuOpen((v) => !v)}
              className="mc-stone-btn flex w-full items-center justify-between px-2.5 py-2 text-left cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                {activeAccount?.kind === "microsoft" ? (
                  <MicrosoftMark />
                ) : (
                  <PixelSkinHeadIcon className="h-5 w-5 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">
                    {activeAccount ? activeAccount.username : "Entrar / Conta"}
                  </p>
                  <p className="flex items-center gap-1 text-[10px] text-zinc-400">
                    <span
                      className={`h-1.5 w-1.5 ${
                        activeAccount?.kind === "microsoft"
                          ? "bg-[#38b33a]"
                          : activeAccount?.kind === "offline"
                          ? "bg-[#a96cff]"
                          : "bg-zinc-500"
                      }`}
                    />
                    {activeAccount?.kind === "microsoft"
                      ? "Conta Microsoft"
                      : activeAccount?.kind === "offline"
                      ? "Perfil Offline"
                      : "Sem conta ativa"}
                  </p>
                </div>
              </div>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            </button>

            {accountMenuOpen && (
              <div className="mc-panel absolute left-0 top-[56px] z-40 w-full p-1.5 space-y-1 shadow-2xl">
                {accountsStore.accounts.map((acc) => {
                  const isActive = acc.id === accountsStore.activeAccountId;
                  return (
                    <button
                      key={acc.id}
                      onClick={() => void handleSelectAccount(acc.id)}
                      className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-xs cursor-pointer ${
                        isActive
                          ? "bg-[#8a3dff] text-white font-bold"
                          : "text-zinc-200 hover:bg-[#32323e]"
                      }`}
                    >
                      <span className="truncate">{acc.username}</span>
                      <span className="text-[9px] uppercase opacity-80">
                        {acc.kind === "microsoft" ? "MS" : "OFF"}
                      </span>
                    </button>
                  );
                })}
                <div className="border-t border-[#363644] pt-1 space-y-1">
                  <button
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setShowAuthScreen(true);
                    }}
                    className="mc-btn-purple w-full py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Logout / Trocar Conta
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Minecraft Edition Switcher (Java | Bedrock) */}
          <div className="space-y-1">
            <p className="px-1 text-[9px] font-bold uppercase tracking-[0.18em] text-zinc-500">
              Edição
            </p>
            <div className="grid grid-cols-2 gap-1.5 border-2 border-[#0e0e13] bg-[#101016] p-1">
              <button
                type="button"
                onClick={() => {
                  setEdition("java");
                  setTab("home");
                }}
                className={`flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                  edition === "java"
                    ? "mc-btn-purple text-white"
                    : "mc-stone-btn text-zinc-300"
                }`}
              >
                <PixelGrassIcon className="h-3.5 w-3.5 shrink-0" />
                Java
              </button>
              <button
                type="button"
                onClick={() => {
                  setEdition("bedrock");
                  setTab("home");
                }}
                className={`flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                  edition === "bedrock"
                    ? "mc-btn-purple text-white"
                    : "mc-stone-btn text-zinc-300"
                }`}
              >
                <PixelStoneIcon className="h-3.5 w-3.5 shrink-0" />
                Bedrock
              </button>
            </div>
          </div>

          {/* Minecraft Beveled Navigation Buttons */}
          <nav className="space-y-1.5 pt-1">
            {navItems.map((item) => {
              const active =
                tab === item.id &&
                (edition === "java" ||
                  item.id === "home" ||
                  item.id === "accounts" ||
                  item.id === "settings");
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (
                      item.id !== "home" &&
                      item.id !== "accounts" &&
                      item.id !== "settings"
                    ) {
                      setEdition("java");
                    }
                    setTab(item.id);
                  }}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-[13px] font-bold cursor-pointer ${
                    active
                      ? "mc-btn-purple text-white"
                      : "mc-stone-btn text-zinc-200"
                  }`}
                >
                  {item.icon}
                  <span className="truncate">
                    {item.id === "home" && edition === "bedrock"
                      ? "Bedrock"
                      : item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="border-t-2 border-[#232130] pt-2.5">
          <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500">
            <span>Velox MC v{appVersion}</span>
            <span className="font-mono text-[#a96cff]">{coldStartMs} ms</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Game Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b-2 border-[#0c0c11] bg-[#212128] px-5">
          <div className="flex min-w-0 items-center gap-3 text-xs">
            {edition === "bedrock" ? (
              <>
                <span className="inline-flex items-center gap-1.5 border border-[#32323e] bg-[#1a1a20] px-2.5 py-1 font-semibold text-zinc-200">
                  <PixelStoneIcon className="h-3.5 w-3.5" />
                  Minecraft: Bedrock Edition
                </span>
                <span className="hidden sm:inline truncate text-zinc-400">
                  {bedrockStatus?.installed
                    ? `Windows · v${bedrockStatus.version ?? "Instalado"}`
                    : "Microsoft Store (Windows 10/11)"}
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 border border-[#32323e] bg-[#1a1a20] px-2.5 py-1 font-semibold text-zinc-200">
                  <PixelGrassIcon className="h-3.5 w-3.5" />
                  {activeProfile.name}
                </span>
                <span className="hidden sm:inline truncate text-zinc-400">
                  {activeProfile.loader === "vanilla"
                    ? "Vanilla"
                    : `Fabric ${activeProfile.loaderVersion}`}{" "}
                  · {activeProfile.enabledMods.length} módulos · MC{" "}
                  {activeProfile.mcVersion}
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {updateInfo?.updateAvailable && updateInfo.downloadUrl && (
              <button
                onClick={() => void handleApplyUpdate()}
                disabled={applyingUpdate}
                className="mc-btn-purple flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-white cursor-pointer disabled:opacity-75"
              >
                <Download className="h-3.5 w-3.5" />
                {applyingUpdate
                  ? updateProgress
                    ? updateProgress.percent >= 100
                      ? "Reiniciando..."
                      : `Baixando ${updateProgress.percent}%...`
                    : "Baixando..."
                  : `Atualizar v${updateInfo.latestVersion}`}
              </button>
            )}

            <button
              onClick={() => setShowAuthScreen(true)}
              className="mc-stone-btn flex items-center gap-2 px-3 py-1 text-xs font-bold text-zinc-100 cursor-pointer"
            >
              <PixelVeloxCrest className="h-3.5 w-3.5" />
              {activeAccount ? "Logout" : "Entrar"}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace (strictly zero horizontal scroll) */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden bg-[#1a1a20] p-5">
          {tab === "home" && edition === "bedrock" && (
            <div className="vx-screen-fade mx-auto flex max-w-[1060px] flex-col gap-5">
              {/* BEDROCK EDITION HERO BANNER */}
              <section className="relative overflow-hidden border-2 border-[#0b0b10] bg-[#14121d] shadow-xl">
                <img
                  src="/assets/velox-hero.jpg"
                  alt="Minecraft Bedrock Edition"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-75"
                />
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(16,13,26,0.88)_0%,rgba(16,13,26,0.52)_55%,rgba(16,13,26,0.85)_100%)]" />

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-5 p-6">
                  <div className="flex flex-col items-start gap-3">
                    <div className="flex items-center gap-2">
                      <span className="border border-[#8a3dff] bg-[#2a154d] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#e2c7ff]">
                        Windows 10 / 11
                      </span>
                      {bedrockStatus?.installed ? (
                        <span className="inline-flex items-center gap-1.5 border border-[#1d5e1f] bg-[#162918] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#78f07a]">
                          <span className="h-1.5 w-1.5 bg-[#38b33a]" />
                          Instalado · v{bedrockStatus.version ?? "Oficial"}
                        </span>
                      ) : (
                        <span className="border border-[#6b4d16] bg-[#292011] px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                          {checkingBedrock
                            ? "Verificando..."
                            : "Não detectado"}
                        </span>
                      )}
                    </div>
                    <VeloxWordmark size="md" />
                    <div className="max-w-lg border-l-4 border-[#38b33a] bg-[#161422]/85 px-3.5 py-2">
                      <h1 className="mc-font text-lg font-black text-white">
                        Minecraft:{" "}
                        <span className="text-[#78f07a]">Bedrock Edition</span>
                      </h1>
                      <p className="mt-0.5 text-xs text-zinc-300">
                        Inicie o Minecraft for Windows oficial com Discord Rich
                        Presence e acesso em 1 clique à pasta{" "}
                        <code className="text-[#c49bff]">com.mojang</code> para
                        mundos, texturas e addons.
                      </p>
                    </div>
                  </div>

                  {/* Quick Switch Back to Java */}
                  <div className="mc-panel-dark flex flex-col gap-2 p-4 min-w-[210px]">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Status da Instalação
                    </span>
                    <p className="mc-font text-sm font-black text-white">
                      {bedrockStatus?.installed
                        ? `v${bedrockStatus.version ?? "Pronto"}`
                        : "Microsoft Store"}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {bedrockStatus?.installed
                        ? "Pronto para jogar via protocolo minecraft://"
                        : "Instale o Minecraft for Windows pela Microsoft Store."}
                    </p>
                    {!bedrockStatus?.installed && (
                      <button
                        type="button"
                        onClick={() =>
                          void openExternalUrl(
                            "ms-windows-store://pdp/?ProductId=9NBLGGH2JHXJ"
                          )
                        }
                        className="mc-btn-purple mt-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Abrir Microsoft Store
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* BEDROCK LAUNCH BAR */}
              <section className="mc-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-2.5 border-2 border-[#0e0e13] bg-[#1a1a20] px-3.5 py-2">
                  <PixelStoneIcon className="h-5 w-5" />
                  <div className="text-left">
                    <div className="text-xs font-bold text-white leading-tight">
                      Minecraft for Windows
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {bedrockStatus?.installed
                        ? `Bedrock ${bedrockStatus.version ?? "Oficial"}`
                        : "Não instalado"}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleLaunchBedrock()}
                  disabled={launchingBedrock || !bedrockStatus?.installed}
                  className="mc-btn-play mc-font flex min-w-[260px] flex-1 items-center justify-center gap-3 px-8 py-3 text-xl font-black uppercase text-white sm:flex-none cursor-pointer disabled:opacity-50"
                >
                  {launchingBedrock ? (
                    <RefreshCw className="h-5 w-5 animate-spin" />
                  ) : (
                    <PixelCreeperBadge className="h-5 w-5" />
                  )}
                  <span>
                    {launchingBedrock ? "Iniciando..." : "JOGAR BEDROCK"}
                  </span>
                  {!launchingBedrock && <PixelCreeperBadge className="h-5 w-5" />}
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenBedrockFolder()}
                    title="Abrir pasta com.mojang no Explorer"
                    className="mc-stone-btn flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold text-zinc-200 cursor-pointer"
                  >
                    <FolderOpen className="h-4 w-4 text-[#b482ff]" />
                    Abrir pasta com.mojang
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRefreshBedrock()}
                    disabled={checkingBedrock}
                    title="Verificar instalação novamente"
                    className="mc-stone-btn p-2.5 text-zinc-200 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${
                        checkingBedrock ? "animate-spin" : ""
                      }`}
                    />
                  </button>
                </div>
              </section>

              {/* BEDROCK FOLDERS & INFO CARDS */}
              <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="mc-panel p-4 space-y-1">
                  <span className="bg-[#38b33a] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                    Mundos
                  </span>
                  <h3 className="mc-font pt-1.5 text-sm font-black text-white">
                    minecraftWorlds
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Faça backup ou importe mapas Bedrock direto pela pasta{" "}
                    <code className="text-[#c49bff]">com.mojang</code>.
                  </p>
                </div>
                <div className="mc-panel p-4 space-y-1">
                  <span className="bg-[#8a3dff] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                    Texturas
                  </span>
                  <h3 className="mc-font pt-1.5 text-sm font-black text-white">
                    resource_packs
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Instale pacotes de texturas, RTX/Vibrant Visuals e UI packs
                    sem precisar caçar diretórios do AppData.
                  </p>
                </div>
                <div className="mc-panel p-4 space-y-1">
                  <span className="bg-[#4f46e5] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                    Addons
                  </span>
                  <h3 className="mc-font pt-1.5 text-sm font-black text-white">
                    behavior_packs
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Gerencie behavior packs e scripts de addons com suporte a
                    Discord Rich Presence integrado.
                  </p>
                </div>
              </section>
            </div>
          )}

          {tab === "home" && edition === "java" && (
            <div className="vx-screen-fade mx-auto flex max-w-[1060px] flex-col gap-5">
              {/* HERO BANNER WITH PORTAL FORTRESS ART + RIGHT PROFILE CARD */}
              <section className="relative overflow-hidden border-2 border-[#0b0b10] bg-[#14121d] shadow-xl">
                <img
                  src="/assets/velox-hero.jpg"
                  alt="Cenário Velox MC"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(16,13,26,0.82)_0%,rgba(16,13,26,0.38)_52%,rgba(16,13,26,0.78)_100%)]" />

                <div className="relative z-10 grid grid-cols-1 items-center gap-4 p-6 md:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="flex flex-col items-start gap-3">
                    <VeloxWordmark size="md" />
                    <div className="max-w-md border-l-4 border-[#8a3dff] bg-[#161422]/85 px-3.5 py-2">
                      <h1 className="mc-font text-lg font-black text-white">
                        Bem-vindo ao{" "}
                        <span className="text-[#b482ff]">Velox MC!</span>
                      </h1>
                      <p className="mt-0.5 text-xs text-zinc-300">
                        Engine otimizada com Sodium + Iris, gerenciamento dual
                        de contas e HUD estilo client.
                      </p>
                    </div>
                  </div>

                  {/* Right "Seu Perfil" Stone Card with 3D Skin */}
                  <div className="mc-panel-dark flex flex-col items-center p-3 text-center">
                    <span className="mc-font text-xs font-black uppercase text-zinc-200">
                      Seu Perfil
                    </span>
                    <div className="my-1">
                      <SkinPreview
                        skin={activeSkin}
                        compact
                        interactive
                        animate={!state.reduceAnimations}
                      />
                    </div>
                    <p className="max-w-[180px] truncate text-xs font-bold text-white">
                      {activeAccount ? activeAccount.username : "Modo Visitante"}
                    </p>
                    <p className="mb-2 flex items-center gap-1 text-[10px] text-zinc-400">
                      <span
                        className={`h-2 w-2 ${
                          activeAccount?.kind === "microsoft"
                            ? "bg-[#38b33a]"
                            : activeAccount?.kind === "offline"
                            ? "bg-[#a96cff]"
                            : "bg-zinc-500"
                        }`}
                      />
                      {activeAccount?.kind === "microsoft"
                        ? "Microsoft Oficial"
                        : activeAccount?.kind === "offline"
                        ? "Perfil Offline"
                        : "Não conectado"}
                    </p>
                    <button
                      onClick={() => setTab("accounts")}
                      className="mc-stone-btn w-full py-1.5 text-[11px] font-bold text-zinc-100 cursor-pointer"
                    >
                      Trocar Conta
                    </button>
                  </div>
                </div>
              </section>

              {/* SIGNATURE MINECRAFT LAUNCH BAR */}
              <section className="mc-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                {/* Version Selector Dropdown */}
                <div className="relative">
                  <button
                    onClick={() => setVersionMenuOpen((v) => !v)}
                    className="mc-stone-btn flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <PixelGrassIcon className="h-5 w-5" />
                    <div className="text-left">
                      <div className="leading-tight">{activeProfile.name}</div>
                      <div className="text-[10px] font-normal text-zinc-400">
                        Fabric {activeProfile.loaderVersion}
                      </div>
                    </div>
                    <ChevronDown className="ml-2 h-4 w-4 text-zinc-400" />
                  </button>

                  {versionMenuOpen && (
                    <div className="mc-panel absolute bottom-14 left-0 z-30 w-60 p-1.5 space-y-1 shadow-2xl">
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
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs cursor-pointer ${
                            p.id === activeProfile.id
                              ? "bg-[#8a3dff] text-white font-bold"
                              : "text-zinc-200 hover:bg-[#32323e]"
                          }`}
                        >
                          <div>
                            <div>{p.name}</div>
                            <div className="text-[10px] opacity-80">
                              MC {p.mcVersion} · {p.enabledMods.length} mods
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

                {/* Big Iconic Green Minecraft JOGAR Button */}
                <button
                  onClick={handleLaunch}
                  disabled={launching}
                  className="mc-btn-play mc-font flex min-w-[240px] flex-1 items-center justify-center gap-3 px-8 py-3 text-xl font-black uppercase text-white sm:flex-none cursor-pointer disabled:opacity-60"
                >
                  {launching ? (
                    <RefreshCw className="h-5 w-5 animate-spin" />
                  ) : (
                    <PixelCreeperBadge className="h-5 w-5" />
                  )}
                  <span className={launching ? "text-xs font-sans font-bold normal-case tracking-normal" : ""}>
                    {launching ? (launchStage ?? "Iniciando...") : "JOGAR"}
                  </span>
                  {!launching && <PixelCreeperBadge className="h-5 w-5" />}
                </button>

                {/* Quick Config / Mods / Folder / Console Shortcuts */}
                <div className="flex flex-wrap items-center gap-2">
                  {runningGame && (
                    <span className="inline-flex items-center gap-1.5 border-2 border-[#1d5e1f] bg-[#162918] px-2.5 py-2 font-mono text-[11px] font-bold text-[#78f07a]">
                      <span className="h-2 w-2 bg-[#38b33a]" />
                      Rodando · PID {runningGame.pid}
                    </span>
                  )}
                  <button
                    onClick={() => void handleOpenInstanceFolder()}
                    title="Abrir pasta da instância no Explorer"
                    className="mc-stone-btn flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold text-zinc-200 cursor-pointer"
                  >
                    <FolderOpen className="h-4 w-4 text-[#b482ff]" />
                    <span className="hidden sm:inline">Abrir Pasta</span>
                  </button>
                  <button
                    onClick={() => setConsoleOpen((v) => !v)}
                    title="Alternar Console do Jogo"
                    className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold cursor-pointer ${
                      consoleOpen
                        ? "mc-btn-purple text-white"
                        : "mc-stone-btn text-zinc-200"
                    }`}
                  >
                    <Terminal className="h-4 w-4" />
                    <span className="hidden sm:inline">Console</span>
                    {gameLogs.length > 0 && (
                      <span className="border border-white/20 bg-black/30 px-1 font-mono text-[10px]">
                        {gameLogs.length}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => setTab("mods")}
                    title="Mods & Shaders"
                    className="mc-stone-btn flex items-center gap-2 px-3 py-2.5 text-xs font-bold text-zinc-200 cursor-pointer"
                  >
                    <PixelCraftingIcon className="h-5 w-5" />
                    <span className="hidden sm:inline">
                      {activeProfile.enabledMods.length} Mods
                    </span>
                  </button>
                  <button
                    onClick={() => setTab("settings")}
                    title="Configurações"
                    className="mc-stone-btn p-2.5 cursor-pointer"
                  >
                    <PixelGearIcon className="h-5 w-5" />
                  </button>
                </div>
              </section>

              {/* Toggleable Live Game Console (last ~150 lines from Minecraft stdout/stderr) */}
              {consoleOpen && (
                <section className="mc-panel p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Terminal className="h-4 w-4 text-[#b482ff]" />
                      <h3 className="mc-font text-xs font-black uppercase text-white">
                        Console do Jogo
                      </h3>
                      <span className="border border-[#343442] bg-[#1a1a20] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                        {gameLogs.length}/150 linhas
                      </span>
                      {runningGame && (
                        <span className="border border-[#1d5e1f] bg-[#162918] px-2 py-0.5 font-mono text-[10px] font-bold text-[#78f07a]">
                          Rodando · PID {runningGame.pid}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyLogs()}
                        disabled={gameLogs.length === 0}
                        className="mc-stone-btn flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-zinc-200 cursor-pointer disabled:opacity-45"
                      >
                        {consoleCopied ? (
                          <Check className="h-3.5 w-3.5 text-[#78f07a]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {consoleCopied ? "Copiado" : "Copiar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setGameLogs([])}
                        disabled={gameLogs.length === 0}
                        className="mc-stone-btn px-2.5 py-1 text-[11px] font-bold text-zinc-300 cursor-pointer disabled:opacity-45"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto border-2 border-[#0e0e13] bg-[#111116] p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
                    {gameLogs.length === 0 ? (
                      <p className="text-zinc-500">
                        Os logs ao vivo do Minecraft aparecerão aqui quando você
                        clicar em JOGAR.
                      </p>
                    ) : (
                      gameLogs.map((line, i) => (
                        <div key={i} className="whitespace-pre-wrap break-all">
                          {line}
                        </div>
                      ))
                    )}
                    <div ref={consoleEndRef} />
                  </div>
                </section>
              )}

              {/* Real Launch Preparation Console Output (shown when JOGAR is clicked) */}
              {launchReport && (
                <section className="mc-panel-dark p-4 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      {launchReport.message}
                    </span>
                    <span className="border border-[#343442] bg-[#26262e] px-2 py-0.5 font-mono text-[11px] text-[#c49bff]">
                      {launchReport.authMode.toUpperCase()} ·{" "}
                      {launchReport.loader} · {launchReport.elapsedMs} ms
                    </span>
                  </div>
                  <div className="overflow-x-auto border border-[#2a2a36] bg-[#141419] px-3 py-2 font-mono text-[11px] text-zinc-400">
                    {launchReport.jvmArgs.join(" ")}
                  </div>
                </section>
              )}

              {/* NOVIDADES & ATUALIZAÇÕES (Minecraft Launcher Thematic Cards) */}
              <section className="space-y-3">
                <div className="flex items-center justify-between border-l-4 border-[#8a3dff] pl-3">
                  <h2 className="mc-font text-sm font-black uppercase text-white">
                    Novidades & Atualizações
                  </h2>
                  <span className="text-[11px] font-semibold text-zinc-400">
                    RAM: {activeProfile.memoryMb / 1024} GB · Shaders:{" "}
                    {activeProfile.activeShader ? "Iris Ativo" : "Desativado"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {NEWS_CARDS.map((card) => (
                    <div
                      key={card.id}
                      className="mc-panel flex flex-col justify-between p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-black tracking-wider ${card.tagBg}`}
                          >
                            {card.tag}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-400">
                            {card.date}
                          </span>
                        </div>
                        <h3 className="mc-font mt-2.5 text-sm font-black text-white">
                          {card.title}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-400">
                          {card.summary}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === "accounts" && (
            <AccountsView
              store={accountsStore}
              activeSkin={activeSkin}
              reduceAnimations={state.reduceAnimations}
              onOpenAuthScreen={() => setShowAuthScreen(true)}
              onOpenAuthModal={openAuthModal}
              onSelectAccount={(id) => void handleSelectAccount(id)}
              onDeleteAccount={(id) => void handleDeleteAccount(id)}
              onRefreshMicrosoft={handleRefreshMicrosoft}
            />
          )}

          {tab === "versions" && (
            <div className="vx-screen-fade mx-auto max-w-[1060px] space-y-4">
              <div>
                <h2 className="mc-font text-xl font-black uppercase text-white">
                  Versões & Perfis
                </h2>
                <p className="text-xs text-zinc-400">
                  Crie perfis para várias versões — o launcher baixa Fabric,
                  Mojang, Sodium e Iris automaticamente.
                </p>
              </div>

              <form
                onSubmit={handleCreateProfile}
                className="mc-panel flex flex-wrap items-end gap-3 p-4"
              >
                <div className="min-w-[170px]">
                  <label className="text-[11px] font-bold text-zinc-300">
                    Buscar Versão
                  </label>
                  <div className="relative mt-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      value={versionSearch}
                      onChange={(e) => setVersionSearch(e.target.value)}
                      placeholder="Ex.: 1.21, 1.20.4, 1.8.9..."
                      className="w-full border-2 border-[#0e0e13] bg-[#15151b] py-2 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#8a3dff]"
                    />
                  </div>
                </div>

                <div className="min-w-[220px]">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-zinc-300">
                      Versão do Minecraft (
                      {versionSearch.trim()
                        ? `${filteredMcVersions.length}/${mcVersions.length}`
                        : mcVersions.length || "..."}
                      )
                    </label>
                    <label className="flex items-center gap-1 text-[10px] text-zinc-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSnapshots}
                        onChange={(e) => setIncludeSnapshots(e.target.checked)}
                        className="accent-[#8a3dff]"
                      />
                      Snapshots
                    </label>
                  </div>
                  <select
                    value={newProfileVersion}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewProfileVersion(val);
                      const info = mcVersions.find((v) => v.id === val);
                      if (info && !info.fabricSupported) {
                        setNewProfileLoader("vanilla");
                      }
                    }}
                    className="mt-1 w-full border-2 border-[#0e0e13] bg-[#15151b] px-3 py-2 text-xs text-white outline-none"
                  >
                    {filteredMcVersions.length > 0 ? (
                      filteredMcVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          Minecraft {v.id}
                          {v.releaseType === "snapshot" ? " [Snapshot]" : ""}
                          {v.fabricSupported ? " · Fabric/Vanilla" : " · Vanilla"}
                        </option>
                      ))
                    ) : mcVersions.length > 0 ? (
                      <option value={newProfileVersion}>
                        Nenhuma versão encontrada para "{versionSearch}"
                      </option>
                    ) : (
                      <option value={newProfileVersion}>
                        Carregando versões da Mojang...
                      </option>
                    )}
                  </select>
                </div>

                <div className="min-w-[140px]">
                  <label className="text-[11px] font-bold text-zinc-300">
                    Loader
                  </label>
                  <select
                    value={newProfileLoader}
                    onChange={(e) =>
                      setNewProfileLoader(e.target.value as "fabric" | "vanilla")
                    }
                    className="mt-1 w-full border-2 border-[#0e0e13] bg-[#15151b] px-3 py-2 text-xs text-white outline-none"
                  >
                    <option
                      value="fabric"
                      disabled={
                        mcVersions.find((v) => v.id === newProfileVersion)
                          ?.fabricSupported === false
                      }
                    >
                      Fabric (Otimizado + Mods)
                    </option>
                    <option value="vanilla">Vanilla (Puro)</option>
                  </select>
                </div>

                <div className="min-w-[180px] flex-1">
                  <label className="text-[11px] font-bold text-zinc-300">
                    Nome do Perfil (opcional)
                  </label>
                  <input
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    placeholder={`Ex.: Velox ${newProfileVersion}`}
                    className="mt-1 w-full border-2 border-[#0e0e13] bg-[#15151b] px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[#8a3dff]"
                  />
                </div>
                <button
                  type="submit"
                  className="mc-btn-purple px-5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  + Criar Perfil
                </button>
              </form>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {state.profiles.map((profile) => {
                  const selected = profile.id === activeProfile.id;
                  return (
                    <div
                      key={profile.id}
                      className={`p-4 border-2 ${
                        selected
                          ? "border-[#8a3dff] bg-[#241c38]"
                          : "mc-panel"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="border border-[#383846] bg-[#1a1a20] px-2 py-0.5 font-mono text-[10px] font-bold text-[#c49bff]">
                            MC {profile.mcVersion} · Fabric{" "}
                            {profile.loaderVersion}
                          </span>
                          <h3 className="mc-font mt-2 text-base font-black text-white">
                            {profile.name}
                          </h3>
                          <p className="mt-1 text-xs text-zinc-400">
                            {profile.enabledMods.length} módulos ativos ·{" "}
                            {profile.memoryMb / 1024} GB RAM ·{" "}
                            {profile.jvmPreset.toUpperCase()}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() =>
                              updateState((prev) => ({
                                ...prev,
                                activeProfileId: profile.id,
                              }))
                            }
                            className={`px-4 py-2 text-xs font-bold cursor-pointer ${
                              selected
                                ? "mc-btn-purple text-white"
                                : "mc-stone-btn text-zinc-200"
                            }`}
                          >
                            {selected ? "Selecionado" : "Usar"}
                          </button>
                          {state.profiles.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteProfile(profile.id)}
                              title={`Remover perfil ${profile.name}`}
                              className="mc-stone-btn p-2 text-zinc-300 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "mods" && (
            <div className="vx-screen-fade mx-auto max-w-[1060px] space-y-4">
              <div className="mc-panel flex flex-wrap items-center gap-2.5 p-2.5">
                <div className="flex gap-1">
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
                      className={`px-3 py-1.5 text-xs font-bold cursor-pointer ${
                        modSubTab === t.id
                          ? "mc-btn-purple text-white"
                          : "mc-stone-btn text-zinc-300"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <span className="border-2 border-[#0e0e13] bg-[#1a1a20] px-2.5 py-1.5 font-mono text-xs text-zinc-300">
                  {activeProfile.mcVersion} · Fabric
                </span>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (modSubTab === "browse") {
                      void runModrinthSearch(modQuery, "mod");
                    } else if (modSubTab === "shaders") {
                      void runModrinthSearch(modQuery, "shader");
                    }
                  }}
                  className="flex min-w-[200px] flex-1 gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      value={modQuery}
                      onChange={(e) => setModQuery(e.target.value)}
                      placeholder={
                        modSubTab === "browse"
                          ? "Buscar mods no Modrinth (ex.: zoomify, continuity)..."
                          : modSubTab === "shaders"
                          ? "Buscar shaders Iris no Modrinth (ex.: complementary, photon)..."
                          : "Filtrar módulos da engine..."
                      }
                      className="w-full border-2 border-[#0e0e13] bg-[#15151b] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#8a3dff]"
                    />
                  </div>
                  {(modSubTab === "browse" || modSubTab === "shaders") && (
                    <button
                      type="submit"
                      disabled={searchingMods}
                      className="mc-btn-purple px-4 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                    >
                      {searchingMods ? "Buscando..." : "Buscar"}
                    </button>
                  )}
                </form>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_200px]">
                <div className="min-w-0 space-y-2">
                  {modSubTab === "core" &&
                    filteredCoreMods.map((mod) => {
                      const enabled = activeProfile.enabledMods.includes(
                        mod.slug
                      );
                      return (
                        <div
                          key={mod.slug}
                          className="mc-panel flex items-center gap-3.5 p-3"
                        >
                          <div
                            className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-[#0e0e13] text-xs font-black"
                            style={{
                              backgroundColor: `${mod.badgeColor}24`,
                              color: mod.badgeColor,
                            }}
                          >
                            {mod.name.slice(0, 2).toUpperCase()}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <h3 className="mc-font text-sm font-black text-white">
                                {mod.name}
                              </h3>
                              <span className="text-[11px] text-zinc-400">
                                {mod.author} · {mod.downloadsLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-zinc-400">
                              {mod.role}
                            </p>
                          </div>

                          <Switch
                            checked={enabled}
                            onChange={() => toggleMod(mod.slug)}
                          />
                        </div>
                      );
                    })}

                  {modSubTab === "browse" && (
                    <>
                      {searchingMods && modResults.length === 0 && (
                        <div className="mc-panel-dark p-8 text-center text-xs text-zinc-400">
                          Carregando mods populares no Modrinth para MC{" "}
                          {activeProfile.mcVersion}...
                        </div>
                      )}
                      {modResults.length === 0 && !searchingMods && (
                        <div className="mc-panel-dark p-8 text-center text-xs text-zinc-400">
                          Nenhum mod encontrado. Digite na barra acima e clique
                          em <strong className="text-white">Buscar</strong> para
                          pesquisar no Modrinth.
                        </div>
                      )}
                      {modResults.map((hit) => {
                        const installed = activeProfile.enabledMods.includes(
                          hit.slug
                        );
                        return (
                          <div
                            key={hit.slug}
                            className="mc-panel flex items-center gap-3.5 p-3"
                          >
                            {hit.iconUrl ? (
                              <img
                                src={hit.iconUrl}
                                alt={hit.title}
                                className="h-11 w-11 shrink-0 border-2 border-[#0e0e13] bg-[#15151b] object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-[#0e0e13] bg-[#1a1a20] text-xs font-bold">
                                MOD
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <h3 className="truncate text-sm font-bold text-white">
                                {hit.title}
                              </h3>
                              <p className="truncate text-xs text-zinc-400">
                                {hit.description}
                              </p>
                            </div>

                            <button
                              onClick={() => toggleMod(hit.slug)}
                              className={`flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer ${
                                installed
                                  ? "mc-btn-play text-white"
                                  : "mc-btn-purple text-white"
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
                    <div className="space-y-4">
                      {/* Installed Shaderpacks in Instance */}
                      <div className="mc-panel p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="mc-font text-xs font-black uppercase text-white">
                              Shaders Instalados na Instância (
                              {installedShaders.length})
                            </h3>
                            <p className="text-[11px] text-zinc-400">
                              Arquivos <code className="text-[#c49bff]">.zip</code>{" "}
                              em <code className="text-zinc-300">shaderpacks/</code>{" "}
                              · alterações gravam direto em{" "}
                              <code className="text-zinc-300">
                                config/iris.properties
                              </code>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleSelectShaderFile(null)}
                            className={`px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                              !activeProfile.activeShader && !activeShaderFile
                                ? "mc-btn-purple text-white"
                                : "mc-stone-btn text-zinc-200"
                            }`}
                          >
                            Desativar Shaders (FPS Máximo)
                          </button>
                        </div>

                        {installedShaders.length === 0 ? (
                          <div className="mc-panel-dark p-3 text-center text-xs text-zinc-400">
                            Nenhum shader instalado ainda nesta instância.
                            Clique em{" "}
                            <strong className="text-white">
                              Baixar & Ativar
                            </strong>{" "}
                            em qualquer shader abaixo.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {installedShaders.map((filename) => {
                              const isActiveFile =
                                activeShaderFile === filename ||
                                activeProfile.activeShader === filename;
                              return (
                                <div
                                  key={filename}
                                  className={`flex items-center justify-between gap-3 border-2 px-3 py-2 ${
                                    isActiveFile
                                      ? "border-[#8a3dff] bg-[#241c38]"
                                      : "border-[#0e0e13] bg-[#1a1a22]"
                                  }`}
                                >
                                  <div className="flex min-w-0 items-center gap-2">
                                    <Sparkles className="h-4 w-4 shrink-0 text-[#b482ff]" />
                                    <span className="truncate font-mono text-xs font-semibold text-white">
                                      {filename}
                                    </span>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSelectShaderFile(filename)
                                      }
                                      className={`px-3 py-1 text-[11px] font-bold cursor-pointer ${
                                        isActiveFile
                                          ? "mc-btn-play text-white"
                                          : "mc-btn-purple text-white"
                                      }`}
                                    >
                                      {isActiveFile ? "Ativo" : "Ativar"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRemoveShader(filename)
                                      }
                                      title={`Remover ${filename}`}
                                      className="mc-stone-btn p-1.5 text-zinc-300 hover:text-red-400 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Curated Iris Shader Presets */}
                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase text-zinc-400">
                          Presets Recomendados
                        </p>
                        {SHADER_PRESETS.filter((sh) => sh.id !== "none").map(
                          (sh) => {
                            const selected =
                              activeProfile.activeShader === sh.id;
                            const isDownloading =
                              installingShaderSlug === sh.id;
                            return (
                              <div
                                key={sh.id}
                                className={`flex items-center justify-between gap-3 border-2 p-3.5 ${
                                  selected
                                    ? "mc-panel-highlight"
                                    : "mc-panel"
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="mc-font text-sm font-black text-white">
                                    {sh.label}
                                  </p>
                                  <p className="text-xs text-zinc-400">
                                    {sh.tag} · Baixa o .zip imediatamente na
                                    instância e ativa no Iris
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={installingShaderSlug !== null}
                                  onClick={() => void handleShaderChange(sh.id)}
                                  className={`flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-60 ${
                                    selected
                                      ? "mc-btn-play text-white"
                                      : "mc-btn-purple text-white"
                                  }`}
                                >
                                  {isDownloading ? (
                                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                  ) : selected ? (
                                    <Check className="h-3.5 w-3.5" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" />
                                  )}
                                  {isDownloading
                                    ? "Baixando..."
                                    : selected
                                    ? "Ativo"
                                    : "Baixar & Ativar"}
                                </button>
                              </div>
                            );
                          }
                        )}
                      </div>

                      {/* Live Modrinth Shaders Catalog */}
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold uppercase text-zinc-400">
                            Shaders Populares do Modrinth (Iris · MC{" "}
                            {activeProfile.mcVersion})
                          </p>
                          {searchingMods && (
                            <span className="text-[11px] text-[#c49bff]">
                              Carregando catálogo...
                            </span>
                          )}
                        </div>
                        {shaderResults.length === 0 && !searchingMods && (
                          <div className="mc-panel-dark p-5 text-center text-xs text-zinc-400">
                            Use a barra de busca acima para encontrar qualquer
                            shader Iris no Modrinth.
                          </div>
                        )}
                        {shaderResults.map((hit) => {
                          const selected =
                            activeProfile.activeShader === hit.slug;
                          const isDownloading =
                            installingShaderSlug === hit.slug;
                          return (
                            <div
                              key={hit.slug}
                              className="mc-panel flex items-center gap-3.5 p-3"
                            >
                              {hit.iconUrl ? (
                                <img
                                  src={hit.iconUrl}
                                  alt={hit.title}
                                  className="h-11 w-11 shrink-0 border-2 border-[#0e0e13] bg-[#15151b] object-cover"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-[#0e0e13] bg-[#1a1a20] text-[10px] font-bold">
                                  IRIS
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <h3 className="truncate text-sm font-bold text-white">
                                  {hit.title}
                                </h3>
                                <p className="truncate text-xs text-zinc-400">
                                  {hit.description}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={installingShaderSlug !== null}
                                onClick={() =>
                                  void handleInstallShaderNow(hit.slug)
                                }
                                className={`flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 ${
                                  selected
                                    ? "mc-btn-play text-white"
                                    : "mc-btn-purple text-white"
                                }`}
                              >
                                {isDownloading ? (
                                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                ) : selected ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                {isDownloading
                                  ? "Baixando..."
                                  : selected
                                  ? "Ativo"
                                  : "Baixar & Ativar"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <aside className="mc-panel-dark h-fit p-3 space-y-1.5">
                  <p className="px-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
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
                        className={`flex w-full items-center px-3 py-2 text-xs font-bold cursor-pointer ${
                          active
                            ? "mc-btn-purple text-white"
                            : "mc-stone-btn text-zinc-300"
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </aside>
              </div>
            </div>
          )}

          {tab === "skins" && (
            <div className="vx-screen-fade mx-auto grid max-w-[1060px] grid-cols-1 gap-5 md:grid-cols-[290px_minmax(0,1fr)]">
              <div className="mc-panel flex flex-col items-center justify-between p-5">
                <div className="w-full text-center">
                  <h2 className="mc-font truncate text-base font-black text-white">
                    {activeSkin.name}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {activeSkin.variant === "slim"
                      ? "Modelo Slim (Alex 3px)"
                      : "Modelo Classic (Steve 4px)"}
                  </p>
                </div>

                <div className="my-3">
                  <SkinPreview
                    skin={activeSkin}
                    interactive
                    animate={!state.reduceAnimations}
                  />
                </div>

                <div className="flex w-full gap-2">
                  <button
                    onClick={() => toggleSkinVariant(activeSkin.id)}
                    className="mc-stone-btn flex-1 py-2 text-xs font-bold text-zinc-200 cursor-pointer"
                  >
                    Slim / Classic
                  </button>
                  <button
                    onClick={() => void handleApplySkin()}
                    disabled={uploadingSkin}
                    className="mc-btn-purple flex-1 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                  >
                    {uploadingSkin ? "Enviando..." : "Aplicar"}
                  </button>
                </div>
              </div>

              <div className="mc-panel flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="mc-font text-base font-black text-white">
                      Biblioteca de Skins
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Arraste o personagem à esquerda para girar em 3D ou
                      importe uma skin PNG 64×64.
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
                    className="mc-btn-purple flex items-center gap-2 px-4 py-2 text-xs font-bold text-white cursor-pointer"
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
                      className={`flex flex-col items-center border-2 p-3 text-center cursor-pointer ${
                        skin.active
                          ? "border-[#8a3dff] bg-[#241c38]"
                          : "mc-panel-dark hover:bg-[#23232e]"
                      }`}
                    >
                      <SkinPreview
                        skin={skin}
                        compact
                        interactive={false}
                        animate={false}
                      />
                      <span className="mt-1 max-w-full truncate text-xs font-bold text-white">
                        {skin.name}
                      </span>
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
            <div className="vx-screen-fade mx-auto max-w-[1060px] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="mc-font text-xl font-black uppercase text-white">
                    Client & HUD
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Módulos salvos automaticamente em{" "}
                    <code className="text-[#c49bff]">
                      config/velox-client.json
                    </code>
                    .
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetHudPositions}
                  className="mc-stone-btn flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-zinc-200 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#b482ff]" />
                  Resetar posições
                </button>
              </div>

              <HudPreview
                hud={state.hud}
                selectedModuleId={selectedHudId}
                onSelectModule={setSelectedHudId}
                onUpdateModule={updateHudModuleProps}
              />

              {/* Selected Module Customizer Bar (Color + Scale + X/Y) */}
              {(() => {
                const chosen = state.hud.modules.find(
                  (m) => m.id === selectedHudId
                );
                if (!chosen) return null;
                return (
                  <div className="mc-panel flex flex-wrap items-center justify-between gap-4 p-4">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-zinc-400">
                        Editando módulo
                      </span>
                      <p className="mc-font text-sm font-black text-white">
                        {chosen.label}{" "}
                        <span className="font-mono text-xs font-normal text-zinc-400">
                          (X: {chosen.x}% · Y: {chosen.y}%)
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-zinc-300">
                          Cor:
                        </span>
                        <div className="flex items-center gap-1.5">
                          {HUD_COLOR_SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() =>
                                updateHudModuleProps(chosen.id, {
                                  accentColor: hex,
                                })
                              }
                              className={`h-6 w-6 border-2 cursor-pointer ${
                                chosen.accentColor.toLowerCase() === hex
                                  ? "border-white scale-110"
                                  : "border-[#0e0e13]"
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <input
                            type="color"
                            value={chosen.accentColor}
                            onChange={(e) =>
                              updateHudModuleProps(chosen.id, {
                                accentColor: e.target.value,
                              })
                            }
                            title="Escolher qualquer cor"
                            className="h-6 w-7 cursor-pointer border-2 border-[#0e0e13] bg-transparent"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-zinc-300">
                          Escala ({chosen.scale.toFixed(2)}x):
                        </span>
                        <input
                          type="range"
                          min={0.7}
                          max={1.5}
                          step={0.05}
                          value={chosen.scale}
                          onChange={(e) =>
                            updateHudModuleProps(chosen.id, {
                              scale: Number(e.target.value),
                            })
                          }
                          className="w-28 accent-[#8a3dff]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="mc-panel p-4 space-y-2">
                  <h3 className="mc-font text-xs font-black uppercase text-zinc-300">
                    Módulos na Tela
                  </h3>
                  {state.hud.modules.map((mod) => (
                    <div
                      key={mod.id}
                      className="mc-panel-dark flex items-center justify-between px-3 py-2"
                    >
                      <span className="text-xs font-semibold text-zinc-100">
                        {mod.label}
                      </span>
                      <Switch
                        checked={mod.enabled}
                        onChange={() => toggleHudModule(mod.id)}
                      />
                    </div>
                  ))}
                </div>

                <div className="mc-panel p-4 space-y-2">
                  <h3 className="mc-font text-xs font-black uppercase text-zinc-300">
                    Opções do Client
                  </h3>
                  {(
                    [
                      {
                        key: "customMainMenu",
                        label: "Menu inicial próprio",
                        desc: "Substitui o menu vanilla por interface temática.",
                      },
                      {
                        key: "toggleSprint",
                        label: "Toggle Sprint",
                        desc: "Mantém corrida ativa com um toque.",
                      },
                      {
                        key: "fullbright",
                        label: "Fullbright",
                        desc: "Visibilidade clara em cavernas.",
                      },
                      {
                        key: "keystrokesShowCps",
                        label: "LMB / RMB + CPS nas Teclas",
                        desc: "Exibe cliques por segundo no Keystrokes.",
                      },
                      {
                        key: "minimalNotifications",
                        label: "Notificações simples",
                        desc: "Avisos discretos no canto da tela.",
                      },
                    ] as const
                  ).map((opt) => (
                    <div
                      key={opt.key}
                      className="mc-panel-dark flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <div>
                        <p className="text-xs font-semibold text-zinc-100">
                          {opt.label}
                        </p>
                        <p className="text-[11px] text-zinc-400">{opt.desc}</p>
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
            <div className="vx-screen-fade mx-auto max-w-3xl space-y-4">
              <div>
                <h2 className="mc-font text-xl font-black uppercase text-white">
                  Configurações
                </h2>
                <p className="text-xs text-zinc-400">
                  Performance, animações, Java 21, RAM e Azure OAuth Client ID.
                </p>
              </div>

              {/* Auto-Updater Card (GitHub Releases — Silent In-Place Update) */}
              <div className="mc-panel p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="mc-font text-sm font-black text-white">
                      Atualizações Automáticas (GitHub Releases)
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Versão instalada:{" "}
                      <strong className="text-white">v{appVersion}</strong>
                      {updateInfo
                        ? updateInfo.updateAvailable
                          ? ` · Nova versão v${updateInfo.latestVersion} disponível!`
                          : " · Atualizado"
                        : ""}
                    </p>
                    <p className="mt-0.5 text-[10px] text-zinc-500">
                      Atualização silenciosa no local — baixa e reinicia
                      automaticamente sem janela de desinstalação.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleCheckUpdatesNow()}
                      disabled={checkingUpdate || applyingUpdate}
                      className="mc-stone-btn px-3.5 py-2 text-xs font-bold text-zinc-100 cursor-pointer disabled:opacity-60"
                    >
                      {checkingUpdate ? "Verificando..." : "Verificar Agora"}
                    </button>
                    {updateInfo?.updateAvailable && updateInfo.downloadUrl && (
                      <button
                        onClick={() => void handleApplyUpdate()}
                        disabled={applyingUpdate}
                        className="mc-btn-purple px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-75"
                      >
                        {applyingUpdate
                          ? updateProgress
                            ? updateProgress.percent >= 100
                              ? "Reiniciando..."
                              : `Baixando ${updateProgress.percent}%...`
                            : "Baixando..."
                          : "Atualizar Agora"}
                      </button>
                    )}
                  </div>
                </div>

                {applyingUpdate && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#c49bff]">
                      <span>
                        {updateProgress && updateProgress.percent >= 100
                          ? "Aplicando atualização e reiniciando..."
                          : "Baixando nova versão silenciosamente..."}
                      </span>
                      <span>{updateProgress?.percent ?? 0}%</span>
                    </div>
                    <div className="h-2.5 w-full border-2 border-[#0e0e13] bg-[#14141a]">
                      <div
                        className="h-full bg-[#8a3dff] transition-all duration-150"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(4, updateProgress?.percent ?? 4)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="mc-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <MicrosoftMark />
                    <div>
                      <h3 className="mc-font text-sm font-black text-white">
                        Azure OAuth Client ID (Microsoft)
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Usado apenas na autenticação oficial Microsoft.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        updateState((prev) => ({
                          ...prev,
                          azureClientId: DEFAULT_AZURE_CLIENT_ID,
                        }));
                        notify("Azure Client ID padrão restaurado.", "info");
                      }}
                      className="mc-stone-btn px-2.5 py-2 text-[11px] font-bold text-zinc-300 cursor-pointer"
                    >
                      Padrão
                    </button>
                    <button
                      onClick={() => openAuthModal("microsoft")}
                      className="mc-btn-purple px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Abrir Login
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type={showClientId ? "text" : "password"}
                    value={state.azureClientId}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        azureClientId: e.target.value,
                      }))
                    }
                    placeholder="Client ID configurado"
                    className="w-full border-2 border-[#0e0e13] bg-[#15151b] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-[#8a3dff]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowClientId((v) => !v)}
                    title={showClientId ? "Ocultar ID" : "Mostrar ID"}
                    className="mc-stone-btn p-2 text-zinc-300 cursor-pointer"
                  >
                    {showClientId ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="mc-panel p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">
                      Memória RAM Alocada
                    </span>
                    <span className="font-mono text-[#c49bff]">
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
                    className="mt-2 w-full accent-[#8a3dff]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="text-xs font-bold text-white">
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
                        notify(
                          `Preset JVM alterado para ${jvmPreset.toUpperCase()}.`,
                          "info"
                        );
                      }}
                      className="mt-1.5 w-full border-2 border-[#0e0e13] bg-[#15151b] px-3 py-2 text-xs text-white outline-none"
                    >
                      <option value="zgc-gen">
                        Java 21 Generational ZGC (Menor latência)
                      </option>
                      <option value="aikar">Aikar G1GC</option>
                      <option value="default">Padrão</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-white">
                      Instalação Java
                    </label>
                    <select
                      value={state.javaPath ?? ""}
                      onChange={(e) => {
                        const nextPath = e.target.value;
                        updateState((prev) => ({
                          ...prev,
                          javaPath: nextPath,
                        }));
                        notify("Instalação Java atualizada.", "info");
                      }}
                      className="mt-1.5 w-full border-2 border-[#0e0e13] bg-[#15151b] px-3 py-2 text-xs text-white outline-none"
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

                {/* Minimize launcher on game launch (working closeOnLaunch) */}
                <div className="mc-panel-dark flex items-center justify-between p-3.5">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Minimizar launcher ao iniciar o jogo
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Minimiza a janela do Velox MC quando o Minecraft abrir e
                      restaura automaticamente ao sair do jogo.
                    </p>
                  </div>
                  <Switch
                    checked={state.closeOnLaunch}
                    onChange={() => {
                      const nextVal = !state.closeOnLaunch;
                      updateState((prev) => ({
                        ...prev,
                        closeOnLaunch: nextVal,
                      }));
                      notify(
                        nextVal
                          ? "O launcher será minimizado ao abrir o Minecraft."
                          : "O launcher permanecerá aberto ao iniciar o jogo.",
                        "info"
                      );
                    }}
                  />
                </div>

                {/* Discord Rich Presence Toggle */}
                <div className="mc-panel-dark flex items-center justify-between p-3.5">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Discord Rich Presence
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Exibe no seu perfil do Discord que você está no Velox MC e
                      qual versão do Minecraft está jogando.
                    </p>
                  </div>
                  <Switch
                    checked={state.discordRpcEnabled}
                    onChange={() => {
                      const nextVal = !state.discordRpcEnabled;
                      updateState((prev) => ({
                        ...prev,
                        discordRpcEnabled: nextVal,
                      }));
                      void setDiscordRpcEnabled(nextVal);
                      notify(
                        nextVal
                          ? "Discord Rich Presence ativado."
                          : "Discord Rich Presence desativado.",
                        "info"
                      );
                    }}
                  />
                </div>

                {/* Disable Animations Option */}
                <div className="mc-panel-dark flex items-center justify-between p-3.5">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Desativar animações (modo ultra-leve)
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Desliga partículas do portal, ametista, movimento do
                      personagem e transições.
                    </p>
                  </div>
                  <Switch
                    checked={state.reduceAnimations}
                    onChange={() => {
                      const nextVal = !state.reduceAnimations;
                      updateState((prev) => ({
                        ...prev,
                        reduceAnimations: nextVal,
                      }));
                      notify(
                        nextVal
                          ? "Animações desativadas (modo ultra-leve)."
                          : "Animações ativadas.",
                        "info"
                      );
                    }}
                  />
                </div>

                <div className="mc-panel-dark flex items-center justify-between p-3.5">
                  <div>
                    <p className="text-xs font-bold text-white">
                      Pré-aquecer cache de manifestos em segundo plano
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Abre o launcher instantaneamente sem esperar requisições
                      de rede.
                    </p>
                  </div>
                  <Switch
                    checked={state.prewarmManifestCache}
                    onChange={() => {
                      const nextVal = !state.prewarmManifestCache;
                      updateState((prev) => ({
                        ...prev,
                        prewarmManifestCache: nextVal,
                      }));
                      notify(
                        nextVal
                          ? "Pré-aquecimento de cache em segundo plano ativado."
                          : "Pré-aquecimento de cache desativado.",
                        "info"
                      );
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Dual Independent Auth Modal (quick add from inside launcher) */}
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        azureClientId={state.azureClientId}
        onSaveClientId={(azureClientId) =>
          updateState((prev) => ({ ...prev, azureClientId }))
        }
        onAccountsChanged={handleAccountsChanged}
        onClose={() => setAuthModalOpen(false)}
      />

      {/* Minimal Minecraft-framed notifications */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`border-2 px-3.5 py-2 text-xs font-bold shadow-xl ${
              toast.tone === "success"
                ? "border-[#1d5e1f] bg-[#162918] text-[#78f07a]"
                : toast.tone === "warn"
                ? "border-[#6b4d16] bg-[#292011] text-amber-200"
                : "border-[#0e0e13] bg-[#26262e] text-zinc-100"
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
      className={`h-5 w-10 shrink-0 border-2 border-[#0e0e13] p-0.5 transition cursor-pointer ${
        checked ? "bg-[#38b33a]" : "bg-[#1a1a20]"
      }`}
    >
      <div
        className={`h-3 w-3.5 bg-zinc-100 transition ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}
