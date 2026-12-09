import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, X } from "lucide-react";
import {
  createOfflineAccount,
  formatErr,
  openExternalUrl,
  pollMicrosoftLogin,
  startMicrosoftLogin,
} from "../lib/bridge";
import {
  PixelGrassIcon,
  PixelLoaderRing,
  PixelShieldIcon,
} from "./PixelIcons";
import type { AccountsStore, DeviceCodeStart, StoredAccount } from "../types";

interface AuthModalProps {
  open: boolean;
  initialMode?: "microsoft" | "offline";
  azureClientId: string;
  onSaveClientId: (clientId: string) => void;
  onAccountsChanged: (store: AccountsStore, latestAccount?: StoredAccount) => void;
  onClose: () => void;
}

export function AuthModal({
  open,
  initialMode = "microsoft",
  azureClientId,
  onSaveClientId,
  onAccountsChanged,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<"microsoft" | "offline">(initialMode);
  const [clientIdInput, setClientIdInput] = useState(azureClientId);
  const [showAdvancedClientId, setShowAdvancedClientId] = useState(false);

  // Microsoft Device Code flow state
  const [flow, setFlow] = useState<DeviceCodeStart | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);

  // Offline profile creation state
  const [offlineName, setOfflineName] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setClientIdInput(azureClientId);
    }
  }, [open, initialMode, azureClientId]);

  useEffect(() => {
    if (!open || !flow) return;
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
          onAccountsChanged(res.store, res.account ?? undefined);
          onClose();
        } else if (res.status === "error") {
          window.clearInterval(timer);
          setError(res.message);
          setFlow(null);
        } else {
          setStatusText(res.message);
        }
      } catch (err) {
        if (!cancelled) {
          window.clearInterval(timer);
          setError(formatErr(err, "Erro ao verificar login."));
          setFlow(null);
        }
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, flow, clientIdInput, onAccountsChanged, onClose]);

  if (!open) return null;

  const handleStartMicrosoft = async () => {
    const trimmed = clientIdInput.trim();
    if (!trimmed) {
      setShowAdvancedClientId(true);
      setError("Informe um Azure Application (client) ID válido.");
      return;
    }
    onSaveClientId(trimmed);
    setBusy(true);
    setError(null);
    setStatusText(null);
    try {
      const started = await startMicrosoftLogin(trimmed);
      setFlow(started);
      setStatusText("Aguardando confirmação no navegador...");
      await openExternalUrl(started.verificationUri);
    } catch (err) {
      setError(formatErr(err, "Não foi possível iniciar o login."));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const store = await createOfflineAccount(offlineName);
      setOfflineName("");
      onAccountsChanged(store);
      onClose();
    } catch (err) {
      setError(formatErr(err, "Nome de usuário inválido."));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!flow) return;
    await navigator.clipboard.writeText(flow.userCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="mc-auth-frame relative w-full max-w-md p-5">
        {/* Corner Amethyst Pixel Accents */}
        <span className="pointer-events-none absolute -left-1 -top-1 h-2.5 w-2.5 bg-[#c084fc]" />
        <span className="pointer-events-none absolute -right-1 -top-1 h-2.5 w-2.5 bg-[#c084fc]" />
        <span className="pointer-events-none absolute -bottom-1 -left-1 h-2.5 w-2.5 bg-[#8b5cf6]" />
        <span className="pointer-events-none absolute -bottom-1 -right-1 h-2.5 w-2.5 bg-[#8b5cf6]" />

        {/* Header */}
        <div className="flex items-center justify-between border-b-2 border-white/[0.07] pb-3">
          <div>
            <h3 className="mc-font text-base font-black text-white">
              Adicionar Conta
            </h3>
            <p className="text-[11px] text-zinc-400">
              Sistemas independentes: conta original Microsoft ou perfil offline
              local
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFlow(null);
              onClose();
            }}
            className="mc-stone-btn p-1.5 text-zinc-300 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Independent Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-2 border border-white/[0.07] bg-black/25 p-1.5">
          <button
            type="button"
            onClick={() => {
              setMode("microsoft");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 text-xs font-bold cursor-pointer ${
              mode === "microsoft"
                ? "mc-btn-purple text-white"
                : "mc-stone-btn text-zinc-300"
            }`}
          >
            <MicrosoftMark />
            Microsoft
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("offline");
              setFlow(null);
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 text-xs font-bold cursor-pointer ${
              mode === "offline"
                ? "mc-btn-purple text-white"
                : "mc-stone-btn text-zinc-300"
            }`}
          >
            <PixelGrassIcon className="h-4 w-4 shrink-0" />
            Perfil Offline
          </button>
        </div>

        {/* Microsoft Official Auth Flow */}
        {mode === "microsoft" && (
          <div className="mt-4 space-y-3">
            <div className="mc-panel-dark p-3 text-[11px] text-zinc-400 space-y-1">
              <p className="font-bold text-zinc-200">
                Autenticação Oficial Microsoft + Mojang
              </p>
              <p>
                Verifica licença oficial do Minecraft Java, importa nickname,
                UUID e skin real e salva tokens no cofre do sistema com
                renovação automática.
              </p>
            </div>

            {!flow ? (
              <button
                type="button"
                onClick={handleStartMicrosoft}
                disabled={busy}
                className="mc-btn-purple flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <PixelLoaderRing className="h-4 w-4" />
                ) : (
                  <PixelShieldIcon className="h-4 w-4" />
                )}
                {busy ? "Gerando código..." : "Entrar com Microsoft"}
              </button>
            ) : (
              <div className="mc-panel-dark p-4 space-y-3">
                <p className="text-xs text-zinc-300">
                  Copie o código e confirme na página oficial da Microsoft:
                </p>
                <div className="flex items-center justify-between border border-white/[0.07] bg-black/25 px-3.5 py-2.5">
                  <span className="font-mono text-lg font-black tracking-[0.2em] text-white">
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
                  className="mc-stone-btn flex w-full items-center justify-center gap-1.5 py-2 text-xs font-semibold text-zinc-100 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir {flow.verificationUri.replace("https://", "")}
                </button>
                {statusText && (
                  <p className="flex items-center justify-center gap-2 text-[11px] text-[#c4b5fd]">
                    <PixelLoaderRing className="h-3.5 w-3.5 shrink-0" />
                    {statusText}
                  </p>
                )}
              </div>
            )}

            {/* Collapsible Azure Client ID override */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowAdvancedClientId((v) => !v)}
                className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {showAdvancedClientId
                  ? "Ocultar Azure Client ID"
                  : "Configurar Azure Client ID personalizado"}
              </button>
              {showAdvancedClientId && (
                <input
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="mt-2 w-full border border-white/[0.07] bg-black/25 px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#8b5cf6]"
                />
              )}
            </div>
          </div>
        )}

        {/* Independent Offline Profile Creation */}
        {mode === "offline" && (
          <form onSubmit={handleCreateOffline} className="mt-4 space-y-3">
            <div className="mc-panel-dark p-3 text-[11px] text-zinc-400 space-y-1">
              <p className="font-bold text-zinc-200">
                Perfil Offline Local (Independente)
              </p>
              <p>
                Crie perfis locais sem precisar de Microsoft ou Azure. Os perfis
                ficam salvos localmente com UUID offline determinístico (sem
                simular tokens oficiais) para instalações licenciadas e uso
                offline compatível com os termos do Minecraft.
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-zinc-200">
                Nome de usuário local
              </label>
              <input
                value={offlineName}
                onChange={(e) => setOfflineName(e.target.value)}
                placeholder="Ex.: MatheusDev"
                maxLength={16}
                autoFocus
                className="mt-1.5 w-full border border-white/[0.07] bg-black/25 px-3 py-2.5 text-xs font-semibold text-white placeholder:text-zinc-600 outline-none focus:border-[#8b5cf6]"
              />
              <p className="mt-1 text-[10px] text-zinc-500">
                3 a 16 caracteres · apenas letras, números e underline (_).
              </p>
            </div>

            <button
              type="submit"
              disabled={busy || offlineName.trim().length < 3}
              className="mc-btn-purple flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            >
              <PixelGrassIcon className="h-4 w-4 shrink-0" />
              Criar Perfil Offline
            </button>
          </form>
        )}

        {error && (
          <div className="mt-3 border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 break-words">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

export function MicrosoftMark() {
  return (
    <span className="grid h-4 w-4 grid-cols-2 gap-[2px] shrink-0">
      <span className="bg-[#f25022]" />
      <span className="bg-[#7fba00]" />
      <span className="bg-[#00a4ef]" />
      <span className="bg-[#ffb900]" />
    </span>
  );
}
