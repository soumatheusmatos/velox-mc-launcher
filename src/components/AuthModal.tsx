import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Loader2, ShieldCheck, X } from "lucide-react";
import {
  openExternalUrl,
  pollMicrosoftLogin,
  startMicrosoftLogin,
} from "../lib/bridge";
import type { DeviceCodeStart, OfficialAccount } from "../types";

interface AuthModalProps {
  open: boolean;
  azureClientId: string;
  onSaveClientId: (clientId: string) => void;
  onAuthorized: (account: OfficialAccount) => void;
  onClose: () => void;
}

export function AuthModal({
  open,
  azureClientId,
  onSaveClientId,
  onAuthorized,
  onClose,
}: AuthModalProps) {
  const [clientIdInput, setClientIdInput] = useState(azureClientId);
  const [flow, setFlow] = useState<DeviceCodeStart | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);

  useEffect(() => {
    setClientIdInput(azureClientId);
  }, [azureClientId]);

  useEffect(() => {
    if (!open || !flow) return;
    let cancelled = false;
    const intervalMs = Math.max(4, flow.interval || 5) * 1000;

    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await pollMicrosoftLogin(clientIdInput, flow.deviceCode);
        if (cancelled) return;
        if (res.status === "authorized" && res.account) {
          window.clearInterval(timer);
          setFlow(null);
          onAuthorized(res.account);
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
          setError(err instanceof Error ? err.message : "Erro ao verificar login.");
          setFlow(null);
        }
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, flow, clientIdInput, onAuthorized, onClose]);

  if (!open) return null;

  const handleStart = async () => {
    const trimmed = clientIdInput.trim();
    if (!trimmed) {
      setError("Cole seu Azure Application (client) ID abaixo para iniciar.");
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

  const copyCode = async () => {
    if (!flow) return;
    await navigator.clipboard.writeText(flow.userCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="vx-surface w-full max-w-md rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MicrosoftMark />
            <div>
              <h3 className="text-sm font-bold text-white">
                Conectar Conta Microsoft
              </h3>
              <p className="text-[11px] text-zinc-400">
                Autenticação oficial OAuth Device Code
              </p>
            </div>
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

        <div className="mt-4 space-y-3">
          <div>
            <label className="text-xs font-medium text-zinc-300">
              Azure Application (client) ID
            </label>
            <input
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="mt-1.5 w-full rounded-xl border border-[#2a2d3d] bg-[#0e0f14] px-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#6d5bff]"
            />
          </div>

          {!flow ? (
            <button
              onClick={handleStart}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#6d5bff] py-2.5 text-xs font-semibold text-white hover:bg-[#7d6cff] transition cursor-pointer disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {busy ? "Gerando código..." : "Gerar Código e Abrir Navegador"}
            </button>
          ) : (
            <div className="rounded-xl border border-[#2e2b4d] bg-[#121122] p-4 space-y-3">
              <p className="text-xs text-zinc-300">
                1. Copie o código abaixo e cole na página oficial da Microsoft:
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

          {error && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/35 px-3 py-2 text-[11px] text-amber-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#232533] pt-3 text-[11px] text-zinc-500">
            <span>Ainda não tem Client ID?</span>
            <button
              onClick={() => void openExternalUrl("https://portal.azure.com")}
              className="flex items-center gap-1 text-[#8d7eff] hover:underline cursor-pointer"
            >
              Abrir Azure Portal
              <ExternalLink className="h-3 w-3" />
            </button>
          </div>
        </div>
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
