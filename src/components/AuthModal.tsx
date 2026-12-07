import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  createOfflineAccount,
  openExternalUrl,
  pollMicrosoftLogin,
  startMicrosoftLogin,
} from "../lib/bridge";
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
          setError(
            err instanceof Error ? err.message : "Erro ao verificar login."
          );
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
      setError(
        err instanceof Error ? err.message : "Não foi possível iniciar o login."
      );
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
      setError(
        err instanceof Error ? err.message : "Nome de usuário inválido."
      );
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="vx-surface w-full max-w-md rounded-2xl p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">Adicionar Conta</h3>
            <p className="text-[11px] text-zinc-400">
              Sistemas independentes: conta original Microsoft ou perfil offline
              local
            </p>
          </div>
          <button
            onClick={() => {
              setFlow(null);
              onClose();
            }}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/6 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Independent Mode Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#232533] bg-[#0e0f14] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("microsoft");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
              mode === "microsoft"
                ? "bg-[#6d5bff] text-white"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <MicrosoftMark />
            Entrar com Microsoft
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("offline");
              setFlow(null);
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
              mode === "offline"
                ? "bg-[#6d5bff] text-white"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Perfil Offline
          </button>
        </div>

        {/* Microsoft Official Auth Flow */}
        {mode === "microsoft" && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-[#222432] bg-[#12131b] p-3 text-[11px] text-zinc-400 space-y-1">
              <p className="font-medium text-zinc-200">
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
                onClick={handleStartMicrosoft}
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#6d5bff] py-2.5 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {busy ? "Gerando código..." : "Entrar com Microsoft"}
              </button>
            ) : (
              <div className="rounded-xl border border-[#2e2b4d] bg-[#121122] p-4 space-y-3">
                <p className="text-xs text-zinc-300">
                  Copie o código e confirme na página oficial da Microsoft:
                </p>
                <div className="flex items-center justify-between rounded-lg bg-[#0e0f14] px-3.5 py-2.5 border border-[#282a38]">
                  <span className="font-mono text-lg font-bold tracking-widest text-white">
                    {flow.userCode}
                  </span>
                  <button
                    onClick={copyCode}
                    className="flex items-center gap-1 rounded-lg bg-[#6d5bff] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#7d6cff] cursor-pointer"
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
                  onClick={() => void openExternalUrl(flow.verificationUri)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2c2e3e] bg-[#171821] py-2 text-xs font-medium text-zinc-200 hover:bg-[#1e202c] cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir {flow.verificationUri.replace("https://", "")}
                </button>
                {statusText && (
                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                    <Loader2 className="h-3 w-3 animate-spin text-[#7c6bff]" />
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
                className="text-[11px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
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
                  className="mt-2 w-full rounded-xl border border-[#2a2d3d] bg-[#0e0f14] px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#6d5bff]"
                />
              )}
            </div>
          </div>
        )}

        {/* Independent Offline Profile Creation */}
        {mode === "offline" && (
          <form onSubmit={handleCreateOffline} className="mt-4 space-y-3">
            <div className="rounded-xl border border-[#222432] bg-[#12131b] p-3 text-[11px] text-zinc-400 space-y-1">
              <p className="font-medium text-zinc-200">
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
              <label className="text-xs font-medium text-zinc-300">
                Nome de usuário local
              </label>
              <input
                value={offlineName}
                onChange={(e) => setOfflineName(e.target.value)}
                placeholder="Ex.: MatheusDev"
                maxLength={16}
                autoFocus
                className="mt-1.5 w-full rounded-xl border border-[#2a2d3d] bg-[#0e0f14] px-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#6d5bff]"
              />
              <p className="mt-1 text-[10px] text-zinc-500">
                3 a 16 caracteres · apenas letras, números e underline (_).
              </p>
            </div>

            <button
              type="submit"
              disabled={busy || offlineName.trim().length < 3}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#6d5bff] py-2.5 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              Criar Perfil Offline
            </button>
          </form>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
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
      <span className="rounded-[1px] bg-[#f25022]" />
      <span className="rounded-[1px] bg-[#7fba00]" />
      <span className="rounded-[1px] bg-[#00a4ef]" />
      <span className="rounded-[1px] bg-[#ffb900]" />
    </span>
  );
}
