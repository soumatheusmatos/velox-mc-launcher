import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Upload } from "lucide-react";
import {
  createOfflineAccount,
  formatErr,
  openExternalUrl,
  pollMicrosoftLogin,
  startMicrosoftLogin,
} from "../lib/bridge";
import { MicrosoftMark } from "./AuthModal";
import {
  PixelBoltIcon,
  PixelGearIcon,
  PixelGrassIcon,
  PixelLoaderRing,
  PixelShieldIcon,
  PixelSkinHeadIcon,
  PixelVeloxCrest,
  VeloxWordmark,
} from "./PixelIcons";
import { SkinPreview } from "./SkinPreview";
import type {
  AccountsStore,
  DeviceCodeStart,
  SkinEntry,
  StoredAccount,
} from "../types";

export type AuthVisualState =
  | "idle"
  | "connecting_microsoft"
  | "awaiting_code"
  | "verifying_license"
  | "loading_profile"
  | "success"
  | "error_connection"
  | "error_expired"
  | "error_no_license"
  | "error_unavailable";

interface AuthScreenProps {
  accountsStore: AccountsStore;
  activeSkin: SkinEntry;
  azureClientId: string;
  reduceAnimations: boolean;
  onSaveClientId: (id: string) => void;
  onAccountsChanged: (
    store: AccountsStore,
    latestAccount?: StoredAccount
  ) => void;
  onUploadLocalSkin: (file: File) => void;
  onSelectExistingAccount: (accountId: string) => Promise<void>;
  onContinueWithoutAccount: () => void;
  onEnterLauncher: () => void;
}

const PORTAL_PARTICLES = [
  { left: "66%", bottom: "16%", dur: "4.2s", delay: "0s", dx: "12px", size: 6 },
  { left: "72%", bottom: "22%", dur: "5.1s", delay: "0.9s", dx: "-14px", size: 5 },
  { left: "78%", bottom: "18%", dur: "3.8s", delay: "1.6s", dx: "10px", size: 7 },
  { left: "70%", bottom: "32%", dur: "4.7s", delay: "2.3s", dx: "-10px", size: 5 },
  { left: "83%", bottom: "26%", dur: "5.4s", delay: "0.4s", dx: "16px", size: 6 },
  { left: "62%", bottom: "20%", dur: "4.9s", delay: "3.1s", dx: "-8px", size: 5 },
];

const AMETHYST_SPARKLES = [
  { left: "14%", top: "24%", dur: "2.6s", delay: "0.2s" },
  { left: "24%", top: "68%", dur: "3.1s", delay: "1.1s" },
  { left: "88%", top: "20%", dur: "2.4s", delay: "0.7s" },
  { left: "91%", top: "66%", dur: "3.3s", delay: "1.8s" },
  { left: "46%", top: "14%", dur: "2.9s", delay: "0.5s" },
];

function classifyAuthError(rawMessage: string): {
  state: AuthVisualState;
  title: string;
  detail: string;
} {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes("licença") ||
    lower.includes("entitlement") ||
    lower.includes("não possui")
  ) {
    return {
      state: "error_no_license",
      title: "Conta sem licença do Minecraft Java",
      detail: rawMessage,
    };
  }
  if (lower.includes("expir") || lower.includes("expired_token")) {
    return {
      state: "error_expired",
      title: "Sessão expirada",
      detail: "O código ou token expirou. Clique abaixo para iniciar novamente.",
    };
  }
  if (
    lower.includes("503") ||
    lower.includes("502") ||
    lower.includes("indispon") ||
    lower.includes("mojang recusou")
  ) {
    return {
      state: "error_unavailable",
      title: "Serviço indisponível ou App não aprovado",
      detail: rawMessage,
    };
  }
  return {
    state: "error_connection",
    title: "Falha de conexão",
    detail: rawMessage,
  };
}

export function AuthScreen({
  accountsStore,
  activeSkin,
  azureClientId,
  reduceAnimations,
  onSaveClientId,
  onAccountsChanged,
  onUploadLocalSkin,
  onSelectExistingAccount,
  onContinueWithoutAccount,
  onEnterLauncher,
}: AuthScreenProps) {
  const [subView, setSubView] = useState<"choice" | "microsoft" | "offline">(
    "choice"
  );
  const [authState, setAuthState] = useState<AuthVisualState>("idle");
  const [feedbackTitle, setFeedbackTitle] = useState("Aguardando autenticação");
  const [feedbackDetail, setFeedbackDetail] = useState("");
  const [flow, setFlow] = useState<DeviceCodeStart | null>(null);
  const [copied, setCopied] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(azureClientId);
  const [showClientIdField, setShowClientIdField] = useState(false);
  const [portalFlash, setPortalFlash] = useState(false);

  // Offline profile form
  const [offlineName, setOfflineName] = useState("");
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [offlineSubmitting, setOfflineSubmitting] = useState(false);
  const skinInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setClientIdInput(azureClientId);
  }, [azureClientId]);

  const offlineClean = offlineName.trim();
  const offlineValid =
    offlineClean.length >= 3 &&
    offlineClean.length <= 16 &&
    /^[A-Za-z0-9_]+$/.test(offlineClean);

  // Non-blocking background polling for Microsoft Device Code
  useEffect(() => {
    if (subView !== "microsoft" || !flow) return;
    let cancelled = false;
    const intervalMs = Math.max(4, flow.interval || 5) * 1000;

    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await pollMicrosoftLogin(clientIdInput, flow.deviceCode);
        if (cancelled) return;
        if (res.status === "authorized" && res.store) {
          window.clearInterval(timer);
          setFlow(null);
          setAuthState("verifying_license");
          setFeedbackTitle("Verificando licença do Minecraft...");
          setFeedbackDetail("Licença confirmada na Mojang.");
          window.setTimeout(() => {
            if (cancelled) return;
            setAuthState("loading_profile");
            setFeedbackTitle("Carregando perfil...");
            setFeedbackDetail("Importando nome, UUID e skin oficial.");
            onAccountsChanged(res.store!, res.account ?? undefined);
            window.setTimeout(() => {
              if (cancelled) return;
              setAuthState("success");
              setFeedbackTitle("Login realizado!");
              setFeedbackDetail(
                `Bem-vindo ao Velox MC, ${res.account?.username ?? "Jogador"}.`
              );
              triggerCinematicEnter();
            }, reduceAnimations ? 40 : 350);
          }, reduceAnimations ? 40 : 300);
        } else if (res.status === "error") {
          window.clearInterval(timer);
          setFlow(null);
          const classified = classifyAuthError(res.message);
          setAuthState(classified.state);
          setFeedbackTitle(classified.title);
          setFeedbackDetail(classified.detail);
        }
      } catch (err) {
        if (!cancelled) {
          window.clearInterval(timer);
          setFlow(null);
          const classified = classifyAuthError(
            formatErr(err, "Erro ao conectar com a Microsoft.")
          );
          setAuthState(classified.state);
          setFeedbackTitle(classified.title);
          setFeedbackDetail(classified.detail);
        }
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [subView, flow, clientIdInput, onAccountsChanged, reduceAnimations]);

  const triggerCinematicEnter = () => {
    if (reduceAnimations) {
      onEnterLauncher();
      return;
    }
    setPortalFlash(true);
    window.setTimeout(() => {
      setPortalFlash(false);
      onEnterLauncher();
    }, 520);
  };

  const beginMicrosoftAuth = async () => {
    setSubView("microsoft");
    const trimmed = clientIdInput.trim();
    if (!trimmed) {
      setShowClientIdField(true);
      setAuthState("error_connection");
      setFeedbackTitle("Azure Client ID ausente");
      setFeedbackDetail("Informe o Application (client) ID para autenticar.");
      return;
    }
    onSaveClientId(trimmed);
    setAuthState("connecting_microsoft");
    setFeedbackTitle("Conectando à Microsoft...");
    setFeedbackDetail("Solicitando código seguro de autenticação OAuth.");
    try {
      const started = await startMicrosoftLogin(trimmed);
      setFlow(started);
      setAuthState("awaiting_code");
      setFeedbackTitle("Aguardando autenticação");
      setFeedbackDetail(
        "Cole o código na página oficial da Microsoft no navegador."
      );
      await openExternalUrl(started.verificationUri);
    } catch (err) {
      const classified = classifyAuthError(
        formatErr(err, "Falha ao conectar à Microsoft.")
      );
      setAuthState(classified.state);
      setFeedbackTitle(classified.title);
      setFeedbackDetail(classified.detail);
    }
  };

  const handleCreateOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offlineValid || offlineSubmitting) return;
    setOfflineError(null);
    setOfflineSubmitting(true);
    try {
      const store = await createOfflineAccount(offlineClean);
      setOfflineName("");
      onAccountsChanged(store);
      setAuthState("success");
      setFeedbackTitle("Perfil offline criado!");
      setFeedbackDetail(`Entrando como ${offlineClean}...`);
      triggerCinematicEnter();
    } catch (err) {
      setOfflineError(formatErr(err, "Não foi possível criar o perfil."));
    } finally {
      setOfflineSubmitting(false);
    }
  };

  const copyCode = async () => {
    if (!flow) return;
    await navigator.clipboard.writeText(flow.userCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const isErrorState = authState.startsWith("error_");

  return (
    <div className="relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-[#13111c] px-5 py-4">
      {/* Optimized Minecraft Portal Castle Background Image */}
      <img
        src="/assets/velox-hero.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-60"
      />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(138,61,255,0.16)_0%,rgba(16,13,26,0.68)_52%,rgba(11,10,18,0.94)_100%)]" />

      {/* Lightweight GPU Portal & Amethyst Particles (disabled when reduceAnimations is true) */}
      {!reduceAnimations && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {PORTAL_PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className="vx-particle-portal absolute bg-[#b482ff] shadow-[0_0_8px_#8a3dff]"
              style={
                {
                  left: p.left,
                  bottom: p.bottom,
                  width: `${p.size}px`,
                  height: `${p.size}px`,
                  "--dur": p.dur,
                  "--delay": p.delay,
                  "--dx": p.dx,
                } as React.CSSProperties
              }
            />
          ))}
          {AMETHYST_SPARKLES.map((s, idx) => (
            <span
              key={`a-${idx}`}
              className="vx-particle-amethyst absolute h-2 w-2 bg-[#e2c7ff] shadow-[0_0_10px_#a96cff]"
              style={
                {
                  left: s.left,
                  top: s.top,
                  "--dur": s.dur,
                  "--delay": s.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Cinematic Portal Transition Overlay on Successful Auth */}
      {portalFlash && (
        <div className="vx-portal-transition pointer-events-none fixed inset-0 z-50 bg-[radial-gradient(circle_at_center,rgba(180,130,255,0.65)_0%,rgba(138,61,255,0.35)_40%,rgba(16,13,26,0.95)_100%)]" />
      )}

      {/* Main Responsive Stage: Wordmark + Balanced Unified Obsidian Auth Monolith */}
      <div className="vx-screen-fade relative z-10 flex w-full max-w-[820px] flex-col items-center gap-4">
        <VeloxWordmark size="lg" />

        {/* Unified Two-Pane Obsidian Frame (balanced at 1240x780, zero overflow) */}
        <div className="mc-auth-frame relative w-full border-[#0b0912] shadow-[0_24px_56px_rgba(0,0,0,0.78),0_0_0_1px_rgba(169,108,255,0.22)]">
          {/* Top Amethyst Pixel Accent Bar */}
          <div className="h-[3px] w-full bg-[linear-gradient(90deg,#571cb8_0%,#a96cff_50%,#571cb8_100%)]" />

          {/* Corner Amethyst Pixel Accents */}
          <span className="pointer-events-none absolute -left-1 -top-1 h-2.5 w-2.5 bg-[#b482ff]" />
          <span className="pointer-events-none absolute -right-1 -top-1 h-2.5 w-2.5 bg-[#b482ff]" />
          <span className="pointer-events-none absolute -bottom-1 -left-1 h-2.5 w-2.5 bg-[#8a3dff]" />
          <span className="pointer-events-none absolute -bottom-1 -right-1 h-2.5 w-2.5 bg-[#8a3dff]" />

          <div className="grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]">
            {/* Left Obsidian Character Pedestal */}
            <div className="hidden md:flex flex-col items-center justify-between border-r-2 border-[#0e0c16] bg-[linear-gradient(180deg,rgba(20,17,31,0.96)_0%,rgba(14,12,22,0.98)_100%)] p-5">
              <div className="flex w-full items-center justify-between border-b border-[#2a2540] pb-2.5">
                <div className="flex items-center gap-1.5">
                  <PixelVeloxCrest className="h-4 w-4" />
                  <span className="mc-font text-[11px] font-black uppercase tracking-wider text-zinc-200">
                    Seu Personagem
                  </span>
                </div>
                <span className="border border-[#372f54] bg-[#211b34] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#c49bff]">
                  {activeSkin.variant === "slim" ? "Slim" : "Classic"}
                </span>
              </div>

              <div className="relative my-2 flex flex-1 items-center justify-center">
                <div className="pointer-events-none absolute h-36 w-36 bg-[radial-gradient(circle,rgba(138,61,255,0.22)_0%,transparent_70%)]" />
                <SkinPreview
                  skin={activeSkin}
                  interactive
                  animate={!reduceAnimations}
                />
              </div>

              <div className="w-full space-y-1.5 text-center">
                <div className="border-2 border-[#0e0e13] bg-[#1a1826] px-3 py-1.5">
                  <p className="truncate text-xs font-bold text-white">
                    {activeSkin.name}
                  </p>
                  <p className="text-[10px] text-zinc-400">
                    Arraste para girar em 3D
                  </p>
                </div>
              </div>
            </div>

            {/* Right Auth Content Pane */}
            <div className="flex min-w-0 flex-col justify-between p-6">
              {subView === "choice" && (
                <div className="space-y-4">
                  <div className="border-l-4 border-[#8a3dff] pl-3">
                    <h1 className="mc-font text-xl font-black uppercase text-white">
                      Entrar na sua conta
                    </h1>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Escolha como deseja autenticar no Velox MC
                    </p>
                  </div>

                  {/* Primary Action: Microsoft Official */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void beginMicrosoftAuth()}
                      className="mc-btn-purple flex w-full items-center gap-3.5 px-4 py-3.5 text-left cursor-pointer"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#160a2b] bg-[#2a154d]">
                        <MicrosoftMark />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="mc-font text-base font-black text-white">
                            Entrar com Microsoft
                          </span>
                          <span className="border border-[#d8b8ff]/40 bg-[#4c1d95] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-purple-100">
                            Oficial
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-purple-100/90">
                          Licença Minecraft Java, UUID e skin oficial sincronizados
                        </div>
                      </div>
                    </button>

                    {/* Secondary Action: Offline Local Profile */}
                    <button
                      type="button"
                      onClick={() => {
                        setSubView("offline");
                        setOfflineError(null);
                      }}
                      className="mc-stone-btn flex w-full items-center gap-3.5 px-4 py-3 text-left cursor-pointer"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#0e0e13] bg-[#1c1c23]">
                        <PixelGrassIcon className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="mc-font text-sm font-black text-white">
                          Perfil Offline Local
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-400">
                          Crie um perfil local sem login Microsoft
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Saved Accounts Quick Switcher (if any exist) */}
                  {accountsStore.accounts.length > 0 && (
                    <div className="border-t-2 border-[#2a273a] pt-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Contas salvas
                        </p>
                        <span className="font-mono text-[10px] text-[#b482ff]">
                          {accountsStore.accounts.length}
                        </span>
                      </div>
                      <div className="max-h-24 space-y-1.5 overflow-y-auto pr-1">
                        {accountsStore.accounts.map((acc) => (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={async () => {
                              await onSelectExistingAccount(acc.id);
                              triggerCinematicEnter();
                            }}
                            className="mc-stone-btn flex w-full items-center justify-between px-3 py-2 text-left text-xs cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {acc.kind === "microsoft" ? (
                                <MicrosoftMark />
                              ) : (
                                <PixelSkinHeadIcon className="h-4 w-4 shrink-0" />
                              )}
                              <span className="truncate font-bold text-white">
                                {acc.username}
                              </span>
                            </div>
                            <span className="border border-[#38334e] bg-[#1b1829] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#c49bff]">
                              {acc.kind === "microsoft" ? "Microsoft" : "Offline"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Pixel Trust Strip */}
                  <div className="flex items-center justify-between border-t-2 border-[#2a273a] pt-3 text-[11px] font-semibold text-zinc-300">
                    <span className="flex items-center gap-1.5">
                      <PixelShieldIcon className="h-4 w-4" />
                      Cofre Seguro
                    </span>
                    <span className="flex items-center gap-1.5">
                      <PixelBoltIcon className="h-4 w-4" />
                      Boot Instantâneo
                    </span>
                    <span className="flex items-center gap-1.5">
                      <PixelGearIcon className="h-4 w-4" />
                      Fabric + Vanilla
                    </span>
                  </div>
                </div>
              )}

              {/* Microsoft Auth Active View with Specific Visual States */}
              {subView === "microsoft" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b-2 border-[#2a273a] pb-3">
                    <div className="flex items-center gap-2.5">
                      <MicrosoftMark />
                      <h2 className="mc-font text-base font-black text-white">
                        Autenticação Microsoft
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFlow(null);
                        setAuthState("idle");
                        setSubView("choice");
                      }}
                      className="mc-stone-btn px-2.5 py-1 text-[11px] font-bold text-zinc-200 cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>

                  {/* Loading / Verifying / Success State Display */}
                  {(authState === "connecting_microsoft" ||
                    authState === "verifying_license" ||
                    authState === "loading_profile" ||
                    authState === "success") && (
                    <div className="mc-panel-dark flex flex-col items-center gap-3 py-7 px-4 text-center">
                      {authState === "success" ? (
                        <div className="flex h-10 w-10 items-center justify-center border-2 border-[#0b190b] bg-[#38b33a] text-white">
                          <Check className="h-6 w-6" />
                        </div>
                      ) : (
                        <PixelLoaderRing className="h-10 w-10" />
                      )}
                      <div>
                        <p className="mc-font text-sm font-black text-white">
                          {feedbackTitle}
                        </p>
                        <p className="mt-1 text-xs text-zinc-400">
                          {feedbackDetail}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Awaiting Device Code Confirmation */}
                  {authState === "awaiting_code" && flow && (
                    <div className="mc-panel-dark space-y-3 p-4">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#c49bff]">
                        <PixelLoaderRing className="h-4 w-4 shrink-0" />
                        <span>{feedbackTitle}</span>
                      </div>
                      <p className="text-xs text-zinc-300">
                        Copie o código abaixo e autorize em{" "}
                        <strong className="text-white">
                          {flow.verificationUri.replace("https://", "")}
                        </strong>
                        :
                      </p>
                      <div className="flex items-center justify-between border-2 border-[#0e0e13] bg-[#12111a] px-3.5 py-2.5">
                        <span className="font-mono text-xl font-black tracking-[0.2em] text-white">
                          {flow.userCode}
                        </span>
                        <button
                          type="button"
                          onClick={copyCode}
                          className="mc-btn-purple flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copied ? "Copiado" : "Copiar"}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openExternalUrl(flow.verificationUri)}
                        className="mc-stone-btn flex w-full items-center justify-center gap-2 py-2 text-xs font-semibold text-zinc-100 cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Abrir página da Microsoft no navegador
                      </button>
                    </div>
                  )}

                  {/* Error Feedback States */}
                  {isErrorState && (
                    <div className="space-y-3 border-2 border-[#5c1e24] bg-[#261217] p-4">
                      <p className="mc-font text-sm font-black text-red-200">
                        {feedbackTitle}
                      </p>
                      <p className="text-xs text-red-200/90 break-words">
                        {feedbackDetail}
                      </p>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void beginMicrosoftAuth()}
                          className="mc-btn-purple flex-1 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          Tentar Novamente
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthState("idle");
                            setSubView("offline");
                          }}
                          className="mc-stone-btn flex-1 py-2 text-xs font-semibold text-zinc-200 cursor-pointer"
                        >
                          Usar Perfil Offline
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Advanced Azure Client ID override */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowClientIdField((v) => !v)}
                      className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      {showClientIdField
                        ? "Ocultar Azure Client ID"
                        : "Alterar Azure Client ID"}
                    </button>
                    {showClientIdField && (
                      <input
                        value={clientIdInput}
                        onChange={(e) => setClientIdInput(e.target.value)}
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        className="mt-2 w-full border-2 border-[#0e0e13] bg-[#121218] px-3 py-2 text-xs font-mono text-zinc-100 outline-none focus:border-[#8a3dff]"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Offline Profile Creation View */}
              {subView === "offline" && (
                <form onSubmit={handleCreateOffline} className="space-y-3.5">
                  <div className="flex items-center justify-between border-b-2 border-[#2a273a] pb-3">
                    <div className="flex items-center gap-2.5">
                      <PixelGrassIcon className="h-5 w-5" />
                      <h2 className="mc-font text-base font-black text-white">
                        Criar Perfil Offline
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSubView("choice")}
                      className="mc-stone-btn px-2.5 py-1 text-[11px] font-bold text-zinc-200 cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-zinc-200">
                      Nome de usuário local:
                    </label>
                    <input
                      value={offlineName}
                      onChange={(e) => setOfflineName(e.target.value)}
                      placeholder="Ex.: Matheus_"
                      maxLength={16}
                      autoFocus
                      className="mt-1.5 w-full border-2 border-[#0e0e13] bg-[#121218] px-3 py-2.5 text-sm font-semibold text-white placeholder:text-zinc-600 outline-none focus:border-[#8a3dff]"
                    />
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      {offlineClean.length === 0 ? (
                        <span className="text-zinc-500">
                          3–16 caracteres (letras, números e _)
                        </span>
                      ) : offlineValid ? (
                        <span className="font-semibold text-[#5ee65f]">
                          Nome válido!
                        </span>
                      ) : (
                        <span className="text-amber-300">
                          Use 3–16 caracteres (apenas A-Z, 0-9 e _)
                        </span>
                      )}
                      <span className="font-mono text-zinc-500">
                        {offlineClean.length}/16
                      </span>
                    </div>
                  </div>

                  {/* Optional local skin upload right during offline profile creation */}
                  <div className="flex items-center justify-between border-2 border-[#0e0e13] bg-[#16161f] px-3 py-2">
                    <div className="flex items-center gap-2 text-xs text-zinc-300 min-w-0">
                      <PixelSkinHeadIcon className="h-4 w-4 shrink-0" />
                      <span className="truncate">
                        Skin local: {activeSkin.name}
                      </span>
                    </div>
                    <input
                      ref={skinInputRef}
                      type="file"
                      accept="image/png"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadLocalSkin(f);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => skinInputRef.current?.click()}
                      className="mc-stone-btn flex shrink-0 items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-zinc-100 cursor-pointer"
                    >
                      <Upload className="h-3 w-3" />
                      Skin PNG
                    </button>
                  </div>

                  <p className="text-[11px] text-zinc-400">
                    Perfil salvo localmente sem login Microsoft. Respeita as
                    exigências de licença para instalações locais e não fabrica
                    tokens oficiais.
                  </p>

                  {offlineError && (
                    <div className="border-2 border-[#5c1e24] bg-[#261217] px-3 py-2 text-xs text-red-200 break-words">
                      {offlineError}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={!offlineValid || offlineSubmitting}
                      className="mc-btn-play mc-font py-2.5 text-sm font-black text-white cursor-pointer disabled:opacity-45"
                    >
                      Criar Perfil
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubView("choice")}
                      className="mc-stone-btn mc-font py-2.5 text-sm font-bold text-zinc-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Discreet Option to Explore Launcher Without Connecting */}
        <button
          type="button"
          onClick={onContinueWithoutAccount}
          className="text-xs font-medium text-zinc-300/80 underline-offset-4 hover:text-white hover:underline transition cursor-pointer"
        >
          Explorar launcher sem conectar uma conta
        </button>
      </div>
    </div>
  );
}
