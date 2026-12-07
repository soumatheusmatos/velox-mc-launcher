export interface LauncherProfile {
  id: string;
  name: string;
  mcVersion: string;
  loader: string;
  loaderVersion: string;
  memoryMb: number;
  jvmPreset: "zgc-gen" | "aikar" | "default" | string;
  enabledMods: string[];
  activeShader: string | null;
  lastPlayed: string | null;
}

export interface HudModuleConfig {
  id: string;
  label: string;
  enabled: boolean;
  x: number;
  y: number;
  scale: number;
  accentColor: string;
}

export interface ClientHudConfig {
  customMainMenu: boolean;
  keystrokesShowCps: boolean;
  keystrokesShowSpace: boolean;
  zoomKey: string;
  toggleSprint: boolean;
  fullbright: boolean;
  minimalNotifications: boolean;
  modules: HudModuleConfig[];
}

export interface SkinEntry {
  id: string;
  name: string;
  variant: "classic" | "slim";
  textureDataUrl: string | null;
  headColor: string;
  accentColor: string;
  active: boolean;
}

export interface StartupCache {
  activeProfileId: string;
  javaPath: string | null;
  closeOnLaunch: boolean;
  prewarmManifestCache: boolean;
  profiles: LauncherProfile[];
  hud: ClientHudConfig;
  skins: SkinEntry[];
}

export interface JavaInstallation {
  path: string;
  version: string;
  major: number;
}

export interface BootstrapPayload {
  state: StartupCache;
  javaInstallations: JavaInstallation[];
  coldStartMs: number;
}

export interface ModrinthModInfo {
  slug: string;
  title: string;
  description: string;
  iconUrl: string | null;
  downloads: number;
  projectType: string;
}

export interface LaunchPreparationReport {
  profileId: string;
  mcVersion: string;
  loader: string;
  modsReady: number;
  modsFromCache: number;
  jvmArgs: string[];
  elapsedMs: number;
  requiresMicrosoftAuth: boolean;
  message: string;
}

export interface CoreEngineMod {
  slug: string;
  name: string;
  role: string;
  category: "Motor Gráfico" | "Shaders" | "Performance" | "Interface";
  recommended: boolean;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: "info" | "success" | "warn";
}
