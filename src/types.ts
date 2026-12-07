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

export type AccountKind = "microsoft" | "offline";

export interface StoredAccount {
  id: string;
  kind: AccountKind;
  username: string;
  uuid: string;
  skinUrl: string | null;
  skinVariant: "classic" | "slim" | null;
  licenseVerified: boolean;
  tokenExpiresAt: number | null;
  createdAt: number;
  lastUsedAt: number;
}

export interface AccountsStore {
  activeAccountId: string | null;
  accounts: StoredAccount[];
}

export interface StartupCache {
  activeProfileId: string;
  javaPath: string | null;
  azureClientId: string;
  accountName: string | null;
  accountUuid: string | null;
  closeOnLaunch: boolean;
  prewarmManifestCache: boolean;
  reduceAnimations: boolean;
  discordRpcEnabled: boolean;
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
  accounts: AccountsStore;
  javaInstallations: JavaInstallation[];
  coldStartMs: number;
  appVersion: string;
}

export interface MinecraftVersionInfo {
  id: string;
  releaseType: string;
  releaseTime: string;
  fabricSupported: boolean;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseNotes: string;
  downloadUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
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
  authMode: "microsoft" | "offline" | "none";
  playerName: string | null;
  playerUuid: string | null;
  licenseVerified: boolean;
  readyToLaunch: boolean;
  launchedPid: number | null;
  reusedAppdataMc: boolean;
  modsReady: number;
  modsFromCache: number;
  jvmArgs: string[];
  elapsedMs: number;
  message: string;
}

export interface DeviceCodeStart {
  userCode: string;
  deviceCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
  message: string;
}

export interface PollLoginResult {
  status: "pending" | "authorized" | "error";
  account: StoredAccount | null;
  store: AccountsStore | null;
  message: string;
}

export interface RefreshSessionResult {
  store: AccountsStore;
  account: StoredAccount;
}

export type ModCategory =
  | "Todos"
  | "Motor Gráfico"
  | "Shaders"
  | "Performance"
  | "Interface";

export interface CoreEngineMod {
  slug: string;
  name: string;
  author: string;
  downloadsLabel: string;
  role: string;
  category: Exclude<ModCategory, "Todos">;
  badgeColor: string;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: "info" | "success" | "warn";
}

export interface GameLogEvent {
  profileId: string;
  line: string;
}

export interface GameExitedEvent {
  profileId: string;
  pid: number;
  exitCode: number | null;
}

export interface BedrockStatus {
  installed: boolean;
  version: string | null;
  dataDir: string | null;
}

export interface SyncModResult {
  slug: string;
  filename: string;
  cached: boolean;
  allFilenames: string[];
}

export interface UpdateProgressEvent {
  downloaded: number;
  total: number;
  percent: number;
}
