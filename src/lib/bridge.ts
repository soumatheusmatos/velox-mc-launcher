import { invoke } from "@tauri-apps/api/core";
import type {
  BootstrapPayload,
  CoreEngineMod,
  DeviceCodeStart,
  LaunchPreparationReport,
  LauncherProfile,
  ModrinthModInfo,
  PollLoginResult,
  StartupCache,
} from "../types";

const LOCAL_CACHE_KEY = "velox_launcher_startup_cache_v2";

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
    id: "ComplementaryReimagined_r5.4.zip",
    label: "Complementary Reimagined",
    tag: "Equilibrado",
  },
  { id: "MakeUp-UltraFast-9.1.zip", label: "MakeUp Ultra Fast", tag: "Leve" },
  { id: "BSL_v8.4.zip", label: "BSL Shaders", tag: "Visual" },
];

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getDefaultCache(): StartupCache {
  return {
    activeProfileId: "velox-1.21.4",
    javaPath:
      "C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.12.101-hotspot\\bin\\java.exe",
    azureClientId: "",
    accountName: null,
    accountUuid: null,
    closeOnLaunch: false,
    prewarmManifestCache: true,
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
        activeShader: "ComplementaryReimagined_r5.4.zip",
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
        id: "velox-amethyst",
        name: "Velox Amethyst",
        variant: "slim",
        textureDataUrl: null,
        headColor: "#1b1c29",
        accentColor: "#7c6bff",
        active: true,
      },
      {
        id: "emerald-knight",
        name: "Emerald Knight",
        variant: "classic",
        textureDataUrl: null,
        headColor: "#0f2922",
        accentColor: "#22c55e",
        active: false,
      },
      {
        id: "obsidian-pvper",
        name: "Obsidian PvP",
        variant: "slim",
        textureDataUrl: null,
        headColor: "#18181f",
        accentColor: "#c084fc",
        active: false,
      },
    ],
  };
}

export async function bootstrapLauncher(): Promise<BootstrapPayload> {
  const start = performance.now();
  if (isTauriRuntime()) {
    const res = await invoke<BootstrapPayload>("bootstrap_launcher");
    return {
      ...res,
      state: {
        ...getDefaultCache(),
        ...res.state,
      },
    };
  }

  let state = getDefaultCache();
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (raw) {
      state = { ...state, ...(JSON.parse(raw) as Partial<StartupCache>) };
    }
  } catch {
    // fallback
  }

  return {
    state,
    javaInstallations: [
      {
        path: "C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.12.101-hotspot\\bin\\java.exe",
        version: 'openjdk version "21.0.12.1" LTS',
        major: 21,
      },
    ],
    coldStartMs: Math.max(1, Math.round(performance.now() - start)),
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

export async function startMicrosoftLogin(
  clientId: string
): Promise<DeviceCodeStart> {
  if (isTauriRuntime()) {
    return invoke<DeviceCodeStart>("start_microsoft_login", { clientId });
  }
  throw new Error(
    "O login Microsoft Device Code roda no aplicativo desktop Tauri (.exe) para evitar bloqueio CORS do navegador."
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
    message: "Execute no app desktop Velox MC (.exe).",
  };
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
      ...(projectType === "mod" ? [["categories:fabric"]] : []),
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

export async function prepareFastLaunch(
  profile: LauncherProfile,
  hasOfficialToken: boolean
): Promise<LaunchPreparationReport> {
  if (isTauriRuntime()) {
    return invoke<LaunchPreparationReport>("prepare_launch", {
      profile,
      hasOfficialToken,
    });
  }

  const start = performance.now();
  await new Promise((r) => setTimeout(r, 180));
  const elapsedMs = Math.round(performance.now() - start);
  const minMb = Math.max(1024, Math.floor(profile.memoryMb / 2));

  return {
    profileId: profile.id,
    mcVersion: profile.mcVersion,
    loader: `${profile.loader} ${profile.loaderVersion}`,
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
    requiresMicrosoftAuth: !hasOfficialToken,
    message: hasOfficialToken
      ? `Engine pronta em ${elapsedMs} ms (${profile.enabledMods.length} módulos em cache).`
      : `Engine preparada em ${elapsedMs} ms (${profile.enabledMods.length} módulos prontos). Conecte sua conta Microsoft oficial para iniciar o jogo.`,
  };
}
