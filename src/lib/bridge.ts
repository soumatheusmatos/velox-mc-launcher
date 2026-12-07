import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AccountsStore,
  BedrockStatus,
  BootstrapPayload,
  CoreEngineMod,
  DeviceCodeStart,
  GameExitedEvent,
  GameLogEvent,
  JavaInstallation,
  LaunchPreparationReport,
  LauncherProfile,
  MinecraftVersionInfo,
  ModrinthModInfo,
  PollLoginResult,
  RefreshSessionResult,
  StartupCache,
  StoredAccount,
  SyncModResult,
  UpdateCheckResult,
  UpdateProgressEvent,
} from "../types";

const LOCAL_CACHE_KEY = "velox_launcher_startup_cache_v3";
const LOCAL_ACCOUNTS_KEY = "velox_launcher_accounts_v1";
export const DEFAULT_AZURE_CLIENT_ID = "5340ef7d-e056-4a03-9387-e0b4cdffcbcc";

export const CORE_ENGINE_MODS: CoreEngineMod[] = [
  {
    slug: "sodium",
    name: "Sodium",
    author: "jellysquid3",
    downloadsLabel: "58.4M",
    role: "Motor gráfico OpenGL de altíssimo FPS que substitui o renderizador vanilla.",
    category: "Motor Gráfico",
    badgeColor: "#22c55e",
  },
  {
    slug: "iris",
    name: "Iris Shaders",
    author: "coderbot",
    downloadsLabel: "41.2M",
    role: "Carregador de shaders moderno totalmente compatível com o Sodium.",
    category: "Shaders",
    badgeColor: "#8b5cf6",
  },
  {
    slug: "lithium",
    name: "Lithium",
    author: "jellysquid3",
    downloadsLabel: "36.8M",
    role: "Otimiza física, IA de mobs e ticks do servidor/mundo sem alterar mecânicas.",
    category: "Performance",
    badgeColor: "#f59e0b",
  },
  {
    slug: "ferrite-core",
    name: "FerriteCore",
    author: "malte0811",
    downloadsLabel: "29.1M",
    role: "Reduz significativamente o uso de memória RAM durante o jogo.",
    category: "Performance",
    badgeColor: "#ef4444",
  },
  {
    slug: "immediatelyfast",
    name: "ImmediatelyFast",
    author: "RK_01",
    downloadsLabel: "18.5M",
    role: "Acelera renderização de entidades, partículas, textos e elementos de HUD.",
    category: "Motor Gráfico",
    badgeColor: "#38bdf8",
  },
  {
    slug: "entityculling",
    name: "Entity Culling",
    author: "tr7zw",
    downloadsLabel: "31.9M",
    role: "Evita renderizar mobs e blocos ocultos atrás de paredes.",
    category: "Performance",
    badgeColor: "#10b981",
  },
  {
    slug: "modmenu",
    name: "Mod Menu",
    author: "Prospector",
    downloadsLabel: "33.7M",
    role: "Tela rápida de ajustes de todos os módulos dentro do jogo.",
    category: "Interface",
    badgeColor: "#6d5bff",
  },
];

export const SHADER_PRESETS = [
  { id: "none", label: "Desativado (FPS Máximo)", tag: "Off" },
  {
    id: "complementary-reimagined",
    label: "Complementary Reimagined",
    tag: "Modrinth · Equilibrado",
  },
  {
    id: "makeup-ultra-fast-shaders",
    label: "MakeUp - Ultra Fast",
    tag: "Modrinth · Leve",
  },
  { id: "bsl-shaders", label: "BSL Shaders", tag: "Modrinth · Cinematográfico" },
  {
    id: "sildurs-vibrant-shaders",
    label: "Sildur's Vibrant Shaders",
    tag: "Modrinth · Vibrante",
  },
];

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function formatErr(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

const FALLBACK_JAVA_INSTALLATIONS: JavaInstallation[] = [
  {
    path: "C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.12.101-hotspot\\bin\\java.exe",
    version: 'openjdk version "21.0.12.1" LTS',
    major: 21,
  },
];

export async function detectJavaInstallations(): Promise<JavaInstallation[]> {
  if (isTauriRuntime()) {
    return invoke<JavaInstallation[]>("detect_java_async");
  }
  return FALLBACK_JAVA_INSTALLATIONS;
}

export function getDefaultCache(): StartupCache {
  return {
    activeProfileId: "velox-1.21.4",
    javaPath:
      "C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.12.101-hotspot\\bin\\java.exe",
    azureClientId: DEFAULT_AZURE_CLIENT_ID,
    accountName: null,
    accountUuid: null,
    closeOnLaunch: false,
    prewarmManifestCache: true,
    reduceAnimations: false,
    discordRpcEnabled: true,
    profiles: [
      {
        id: "velox-1.21.4",
        name: "Velox 1.21.4",
        mcVersion: "1.21.4",
        loader: "fabric",
        loaderVersion: "0.16.10",
        memoryMb: 4096,
        jvmPreset: "zgc-gen",
        enabledMods: [
          "sodium",
          "iris",
          "lithium",
          "ferrite-core",
          "immediatelyfast",
          "entityculling",
        ],
        activeShader: "complementary-reimagined",
        lastPlayed: null,
      },
      {
        id: "velox-1.21.1",
        name: "Velox PvP 1.21.1",
        mcVersion: "1.21.1",
        loader: "fabric",
        loaderVersion: "0.16.10",
        memoryMb: 4096,
        jvmPreset: "zgc-gen",
        enabledMods: [
          "sodium",
          "lithium",
          "ferrite-core",
          "immediatelyfast",
          "entityculling",
        ],
        activeShader: null,
        lastPlayed: null,
      },
    ],
    hud: {
      customMainMenu: true,
      keystrokesShowCps: true,
      keystrokesShowSpace: true,
      zoomKey: "C",
      toggleSprint: true,
      fullbright: true,
      minimalNotifications: true,
      modules: [
        {
          id: "keystrokes",
          label: "Teclas (Keystrokes)",
          enabled: true,
          x: 82,
          y: 74,
          scale: 1.0,
          accentColor: "#6d5bff",
        },
        {
          id: "fps",
          label: "Contador de FPS",
          enabled: true,
          x: 4,
          y: 6,
          scale: 1.0,
          accentColor: "#22c55e",
        },
        {
          id: "cps",
          label: "Cliques por Segundo (CPS)",
          enabled: true,
          x: 4,
          y: 18,
          scale: 1.0,
          accentColor: "#6d5bff",
        },
        {
          id: "coords",
          label: "Coordenadas & Bioma",
          enabled: true,
          x: 4,
          y: 30,
          scale: 0.95,
          accentColor: "#a78bfa",
        },
        {
          id: "ping",
          label: "Ping / Latência",
          enabled: true,
          x: 84,
          y: 6,
          scale: 1.0,
          accentColor: "#fbbf24",
        },
        {
          id: "armor",
          label: "Armor & Status HUD",
          enabled: true,
          x: 4,
          y: 76,
          scale: 1.0,
          accentColor: "#f472b6",
        },
        {
          id: "crosshair",
          label: "Mira Customizada",
          enabled: true,
          x: 50,
          y: 50,
          scale: 1.0,
          accentColor: "#ffffff",
        },
      ],
    },
    skins: [
      {
        id: "default-steve",
        name: "Steve",
        variant: "classic",
        textureDataUrl: null,
        headColor: "#c69674",
        accentColor: "#22a5b8",
        active: true,
      },
      {
        id: "default-alex",
        name: "Alex",
        variant: "slim",
        textureDataUrl: null,
        headColor: "#d9a986",
        accentColor: "#5ea83b",
        active: false,
      },
    ],
  };
}

function loadLocalAccounts(): AccountsStore {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (raw) return JSON.parse(raw) as AccountsStore;
  } catch {
    // ignore
  }
  return { activeAccountId: null, accounts: [] };
}

function saveLocalAccounts(store: AccountsStore): void {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(store));
}

function browserDeterministicOfflineUuid(username: string): string {
  // Deterministic preview-only fallback UUID when running in browser dev preview (native Rust uses real MD5 UUIDv3)
  let h1 = 0xdeadbeef ^ username.length;
  let h2 = 0x41c6ce57 ^ username.length;
  for (let i = 0; i < username.length; i++) {
    const ch = username.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const hex =
    ((h1 >>> 0).toString(16).padStart(8, "0") +
      (h2 >>> 0).toString(16).padStart(8, "0") +
      ((h1 ^ h2) >>> 0).toString(16).padStart(8, "0") +
      ((h1 + h2) >>> 0).toString(16).padStart(8, "0")).slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-3${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function bootstrapLauncher(): Promise<BootstrapPayload> {
  const start = performance.now();
  if (isTauriRuntime()) {
    const res = await invoke<BootstrapPayload>("bootstrap_launcher");
    const merged = {
      ...getDefaultCache(),
      ...res.state,
    };
    if (!merged.azureClientId.trim()) {
      merged.azureClientId = DEFAULT_AZURE_CLIENT_ID;
    }
    return {
      ...res,
      state: merged,
    };
  }

  let state = getDefaultCache();
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (raw) {
      state = { ...state, ...(JSON.parse(raw) as Partial<StartupCache>) };
      if (!state.azureClientId.trim()) {
        state.azureClientId = DEFAULT_AZURE_CLIENT_ID;
      }
    }
  } catch {
    // fallback
  }

  return {
    state,
    accounts: loadLocalAccounts(),
    javaInstallations: [],
    coldStartMs: Math.max(1, Math.round(performance.now() - start)),
    appVersion: "0.7.0",
  };
}

export async function persistLauncherState(state: StartupCache): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("persist_launcher_state", { state });
    return;
  }
  localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(state));
}

export async function warmCacheBackground(): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke("warm_cache_background");
    } catch {
      // silent background refresh
    }
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("open_url", { url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

// --- Independent Offline Profile System ---

export async function createOfflineAccount(
  username: string
): Promise<AccountsStore> {
  if (isTauriRuntime()) {
    return invoke<AccountsStore>("create_offline_account", { username });
  }

  const clean = username.trim();
  if (clean.length < 3 || clean.length > 16 || !/^[A-Za-z0-9_]+$/.test(clean)) {
    throw new Error(
      "Use de 3 a 16 caracteres (apenas letras, números e underline)."
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const id = `offline:${clean.toLowerCase()}`;
  const store = loadLocalAccounts();
  const existing = store.accounts.find((a) => a.id === id);

  if (existing) {
    existing.username = clean;
    existing.lastUsedAt = now;
  } else {
    const entry: StoredAccount = {
      id,
      kind: "offline",
      username: clean,
      uuid: browserDeterministicOfflineUuid(clean),
      skinUrl: null,
      skinVariant: null,
      licenseVerified: false,
      tokenExpiresAt: null,
      createdAt: now,
      lastUsedAt: now,
    };
    store.accounts.push(entry);
  }

  store.activeAccountId = id;
  saveLocalAccounts(store);
  return store;
}

export async function selectAccount(accountId: string): Promise<AccountsStore> {
  if (isTauriRuntime()) {
    return invoke<AccountsStore>("select_account", { accountId });
  }
  const store = loadLocalAccounts();
  const target = store.accounts.find((a) => a.id === accountId);
  if (!target) throw new Error("Conta não encontrada.");
  target.lastUsedAt = Math.floor(Date.now() / 1000);
  store.activeAccountId = accountId;
  saveLocalAccounts(store);
  return store;
}

export async function deleteAccount(accountId: string): Promise<AccountsStore> {
  if (isTauriRuntime()) {
    return invoke<AccountsStore>("delete_account", { accountId });
  }
  const store = loadLocalAccounts();
  store.accounts = store.accounts.filter((a) => a.id !== accountId);
  if (store.activeAccountId === accountId) {
    store.activeAccountId = store.accounts[0]?.id ?? null;
  }
  saveLocalAccounts(store);
  return store;
}

// --- Independent Official Microsoft OAuth System ---

export async function startMicrosoftLogin(
  clientId: string
): Promise<DeviceCodeStart> {
  if (isTauriRuntime()) {
    return invoke<DeviceCodeStart>("start_microsoft_login", { clientId });
  }
  throw new Error(
    "A autenticação oficial Microsoft roda no app desktop Velox MC (.exe) para proteger tokens no cofre do Windows e evitar CORS."
  );
}

export async function pollMicrosoftLogin(
  clientId: string,
  deviceCode: string
): Promise<PollLoginResult> {
  if (isTauriRuntime()) {
    return invoke<PollLoginResult>("poll_microsoft_login", {
      clientId,
      deviceCode,
    });
  }
  return {
    status: "error",
    account: null,
    store: null,
    message: "Execute no app desktop Velox MC (.exe).",
  };
}

export async function refreshMicrosoftSession(
  clientId: string,
  accountId: string
): Promise<RefreshSessionResult> {
  if (isTauriRuntime()) {
    return invoke<RefreshSessionResult>("refresh_microsoft_session", {
      clientId,
      accountId,
    });
  }
  throw new Error("A renovação segura de token ocorre no app desktop Velox MC.");
}

export async function uploadMicrosoftSkin(
  clientId: string,
  accountId: string,
  variant: "classic" | "slim",
  pngBase64: string
): Promise<AccountsStore> {
  if (isTauriRuntime()) {
    return invoke<AccountsStore>("upload_microsoft_skin", {
      clientId,
      accountId,
      variant,
      pngBase64,
    });
  }
  throw new Error(
    "O envio oficial de skin para a Mojang ocorre no app desktop Velox MC (.exe)."
  );
}

export async function searchModrinthMods(
  query: string,
  mcVersion: string,
  projectType: "mod" | "shader" = "mod"
): Promise<ModrinthModInfo[]> {
  if (isTauriRuntime()) {
    return invoke<ModrinthModInfo[]>("search_mods", {
      query,
      mcVersion,
      projectType,
    });
  }

  const facets = encodeURIComponent(
    JSON.stringify([
      [`project_type:${projectType}`],
      [`versions:${mcVersion}`],
      ...(projectType === "mod"
        ? [["categories:fabric"]]
        : [["categories:iris"]]),
    ])
  );
  const url = `https://api.modrinth.com/v2/search?query=${encodeURIComponent(query)}&facets=${facets}&limit=12`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error("Falha ao consultar Modrinth");
  }
  const data = (await resp.json()) as {
    hits: Array<{
      slug: string;
      title: string;
      description: string;
      icon_url: string | null;
      downloads: number;
      project_type: string;
    }>;
  };
  return data.hits.map((h) => ({
    slug: h.slug,
    title: h.title,
    description: h.description,
    iconUrl: h.icon_url,
    downloads: h.downloads,
    projectType: h.project_type,
  }));
}

export async function getMinecraftVersions(
  includeSnapshots = false
): Promise<MinecraftVersionInfo[]> {
  if (isTauriRuntime()) {
    return invoke<MinecraftVersionInfo[]>("get_minecraft_versions", {
      includeSnapshots,
    });
  }

  try {
    const resp = await fetch(
      "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
    );
    if (!resp.ok) throw new Error("manifest error");
    const data = (await resp.json()) as {
      versions: Array<{ id: string; type: string; releaseTime: string }>;
    };
    return data.versions
      .filter(
        (v) =>
          v.type === "release" || (includeSnapshots && v.type === "snapshot")
      )
      .map((v) => ({
        id: v.id,
        releaseType: v.type,
        releaseTime: v.releaseTime,
        fabricSupported:
          /^1\.(1[4-9]|2[0-9])/.test(v.id) || v.type === "snapshot",
      }));
  } catch {
    return [
      "1.21.11",
      "1.21.5",
      "1.21.4",
      "1.21.1",
      "1.21",
      "1.20.4",
      "1.20.1",
      "1.19.4",
      "1.18.2",
      "1.16.5",
      "1.12.2",
      "1.8.9",
    ].map((id) => ({
      id,
      releaseType: "release",
      releaseTime: "",
      fabricSupported: /^1\.(1[4-9]|2[0-9])/.test(id),
    }));
  }
}

export async function checkUpdates(): Promise<UpdateCheckResult> {
  if (isTauriRuntime()) {
    return invoke<UpdateCheckResult>("check_updates");
  }
  return {
    currentVersion: "0.7.0",
    latestVersion: "0.7.0",
    updateAvailable: false,
    releaseNotes: "Preview web local (auto-update ativo no app desktop instalado).",
    downloadUrl: null,
    assetName: null,
    assetSize: null,
  };
}

export async function applyUpdate(
  downloadUrl: string,
  assetName: string
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("apply_update", { downloadUrl, assetName });
  }
  throw new Error("Auto-update disponível no app desktop instalado.");
}

export async function setDiscordRpcEnabled(enabled: boolean): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("set_discord_rpc", { enabled });
  }
}

export async function listenLaunchProgress(
  onStage: (stage: string) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisten = await listen<{ stage: string }>("launch-progress", (e) => {
    onStage(e.payload.stage);
  });
  return unlisten;
}

export async function listenGameLog(
  onLog: (event: GameLogEvent) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisten = await listen<GameLogEvent>("game-log", (e) => {
    onLog(e.payload);
  });
  return unlisten;
}

export async function listenGameExited(
  onExit: (event: GameExitedEvent) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisten = await listen<GameExitedEvent>("game-exited", (e) => {
    onExit(e.payload);
  });
  return unlisten;
}

export async function openInstanceFolder(profileId: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("open_instance_folder", { profileId });
    return;
  }
  throw new Error(
    "A abertura da pasta da instância está disponível no app desktop Velox MC (.exe)."
  );
}

export async function listenUpdateProgress(
  onProgress: (event: UpdateProgressEvent) => void
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisten = await listen<UpdateProgressEvent>("update-progress", (e) => {
    onProgress(e.payload);
  });
  return unlisten;
}

export async function setWindowMinimized(minimized: boolean): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("set_window_minimized", { minimized });
  }
}

// --- Minecraft: Bedrock Edition ---

export async function detectBedrockEdition(): Promise<BedrockStatus> {
  if (isTauriRuntime()) {
    return invoke<BedrockStatus>("detect_bedrock_edition");
  }
  return {
    installed: false,
    version: null,
    dataDir: null,
  };
}

export async function launchBedrockEdition(): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("launch_bedrock_edition");
  }
  throw new Error(
    "O lançamento do Minecraft: Bedrock Edition está disponível no app desktop Velox MC (.exe)."
  );
}

export async function openBedrockFolder(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("open_bedrock_folder");
    return;
  }
  throw new Error(
    "A abertura da pasta com.mojang está disponível no app desktop Velox MC (.exe)."
  );
}

// --- Instant Modrinth Shaders Management ---

export async function installShaderNow(
  profileId: string,
  slug: string,
  mcVersion: string
): Promise<SyncModResult> {
  if (isTauriRuntime()) {
    return invoke<SyncModResult>("install_shader_now", {
      profileId,
      slug,
      mcVersion,
    });
  }
  throw new Error(
    "O download imediato de shaders do Modrinth ocorre no app desktop Velox MC (.exe)."
  );
}

export async function listInstalledShaders(
  profileId: string
): Promise<string[]> {
  if (isTauriRuntime()) {
    return invoke<string[]>("list_installed_shaders", { profileId });
  }
  return [];
}

export async function removeShader(
  profileId: string,
  filename: string
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("remove_shader", { profileId, filename });
    return;
  }
  throw new Error(
    "A remoção de shaderpacks ocorre no app desktop Velox MC (.exe)."
  );
}

export async function setActiveShaderFile(
  profileId: string,
  filename: string | null
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("set_active_shader_file", { profileId, filename });
    return;
  }
}

export async function prepareFastLaunch(
  profile: LauncherProfile,
  accountId: string | null,
  azureClientId: string,
  javaPath: string | null
): Promise<LaunchPreparationReport> {
  if (isTauriRuntime()) {
    return invoke<LaunchPreparationReport>("prepare_launch", {
      profile,
      accountId,
      azureClientId,
      javaPath,
    });
  }

  const start = performance.now();
  await new Promise((r) => setTimeout(r, 150));
  const elapsedMs = Math.round(performance.now() - start);
  const minMb = Math.max(1024, Math.floor(profile.memoryMb / 2));
  const store = loadLocalAccounts();
  const active = store.accounts.find(
    (a) => a.id === (accountId ?? store.activeAccountId)
  );

  if (!active) {
    return {
      profileId: profile.id,
      mcVersion: profile.mcVersion,
      loader: `${profile.loader} ${profile.loaderVersion}`,
      authMode: "none",
      playerName: null,
      playerUuid: null,
      licenseVerified: false,
      readyToLaunch: false,
      launchedPid: null,
      reusedAppdataMc: false,
      modsReady: profile.enabledMods.length,
      modsFromCache: profile.enabledMods.length,
      jvmArgs: [
        `-Xms${minMb}M`,
        `-Xmx${profile.memoryMb}M`,
        "-XX:+UseZGC",
        "-XX:+ZGenerational",
      ],
      elapsedMs,
      message:
        "Selecione uma conta Microsoft oficial ou crie um perfil offline na aba Contas.",
    };
  }

  const hasVerifiedMs = store.accounts.some(
    (a) => a.kind === "microsoft" && a.licenseVerified
  );
  return {
    profileId: profile.id,
    mcVersion: profile.mcVersion,
    loader: `${profile.loader} ${profile.loaderVersion}`,
    authMode: active.kind,
    playerName: active.username,
    playerUuid: active.uuid,
    licenseVerified:
      active.kind === "microsoft" ? active.licenseVerified : hasVerifiedMs,
    readyToLaunch:
      active.kind === "microsoft" ? active.licenseVerified : hasVerifiedMs,
    launchedPid: null,
    reusedAppdataMc: false,
    modsReady: profile.enabledMods.length,
    modsFromCache: profile.enabledMods.length,
    jvmArgs: [
      `-Xms${minMb}M`,
      `-Xmx${profile.memoryMb}M`,
      "-XX:+UseZGC",
      "-XX:+ZGenerational",
      "-XX:+AlwaysPreTouch",
    ],
    elapsedMs,
    message:
      "Execute pelo aplicativo instalado Velox MC (.exe) para iniciar o processo Java do Minecraft.",
  };
}
