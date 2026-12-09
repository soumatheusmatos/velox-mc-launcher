import { useState } from "react";
import { Check, RefreshCw, Trash2 } from "lucide-react";
import { MicrosoftMark } from "./AuthModal";
import {
  PixelGrassIcon,
  PixelShieldIcon,
  PixelSkinHeadIcon,
} from "./PixelIcons";
import { SkinPreview } from "./SkinPreview";
import type { AccountsStore, SkinEntry, StoredAccount } from "../types";

interface AccountsViewProps {
  store: AccountsStore;
  activeSkin: SkinEntry;
  reduceAnimations: boolean;
  onOpenAuthScreen: () => void;
  onOpenAuthModal: (mode: "microsoft" | "offline") => void;
  onSelectAccount: (accountId: string) => void;
  onDeleteAccount: (accountId: string) => void;
  onRefreshMicrosoft: (accountId: string) => Promise<void>;
}

export function AccountsView({
  store,
  activeSkin,
  reduceAnimations,
  onOpenAuthScreen,
  onOpenAuthModal,
  onSelectAccount,
  onDeleteAccount,
  onRefreshMicrosoft,
}: AccountsViewProps) {
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const msAccounts = store.accounts.filter((a) => a.kind === "microsoft");
  const offlineAccounts = store.accounts.filter((a) => a.kind === "offline");
  const activeAccount =
    store.accounts.find((a) => a.id === store.activeAccountId) ?? null;

  const handleRefresh = async (id: string) => {
    setRefreshingId(id);
    try {
      await onRefreshMicrosoft(id);
    } finally {
      setRefreshingId(null);
    }
  };

  const formatExpiry = (exp: number | null) => {
    if (!exp) return "Sessão não renovada";
    const diffMin = Math.round((exp - Date.now() / 1000) / 60);
    if (diffMin <= 0) return "Sessão expirada (renova ao jogar)";
    if (diffMin < 60) return `Token válido por ${diffMin} min`;
    return `Token válido por ${Math.round(diffMin / 60)}h`;
  };

  const renderCard = (acc: StoredAccount) => {
    const isActive = store.activeAccountId === acc.id;
    const isMs = acc.kind === "microsoft";

    return (
      <div
        key={acc.id}
        className={`flex items-center justify-between gap-3 border p-3 transition ${
          isActive
            ? "border-[#8b5cf6] bg-[#8b5cf6]/10"
            : "border-white/[0.07] bg-[#1c1c23] hover:bg-[#23232c]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center border border-white/[0.07] bg-white/[0.04]">
            {isMs ? (
              <MicrosoftMark />
            ) : (
              <PixelSkinHeadIcon className="h-6 w-6" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mc-font truncate text-sm font-black text-white">
                {acc.username}
              </span>
              {isMs && acc.licenseVerified && (
                <span className="inline-flex items-center gap-1 border border-[#10b981]/30 bg-[#163618] px-1.5 py-0.5 text-[10px] font-bold text-[#65e667]">
                  <PixelShieldIcon className="h-3 w-3" />
                  Licença verificada
                </span>
              )}
              {!isMs && (
                <span className="border border-white/[0.07] bg-[#26262f] px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                  Perfil Offline
                </span>
              )}
            </div>
            <p className="truncate font-mono text-[10px] text-zinc-400">
              UUID: {acc.uuid}
              {isMs ? ` · ${formatExpiry(acc.tokenExpiresAt)}` : ""}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isMs && (
            <button
              onClick={() => void handleRefresh(acc.id)}
              disabled={refreshingId === acc.id}
              title="Renovar token e sincronizar skin"
              className="mc-stone-btn p-2 text-zinc-200 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  refreshingId === acc.id ? "animate-spin" : ""
                }`}
              />
            </button>
          )}

          <button
            onClick={() => onSelectAccount(acc.id)}
            className={`flex items-center gap-1 px-3 py-1.5 text-xs font-bold cursor-pointer ${
              isActive
                ? "mc-btn-purple text-white"
                : "mc-stone-btn text-zinc-200"
            }`}
          >
            {isActive && <Check className="h-3.5 w-3.5" />}
            {isActive ? "Ativa" : "Usar"}
          </button>

          <button
            onClick={() => onDeleteAccount(acc.id)}
            title="Remover conta"
            className="mc-stone-btn p-2 text-zinc-300 hover:text-red-400 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="vx-screen-fade mx-auto max-w-[1060px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="mc-font text-xl font-black uppercase text-white">
            Gerenciador de Contas
          </h2>
          <p className="text-xs text-zinc-400">
            Dois sistemas independentes: Contas Microsoft oficiais (tokens no
            cofre do SO) e Perfis Offline locais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onOpenAuthModal("microsoft")}
            className="mc-btn-purple flex items-center gap-2 px-4 py-2 text-xs font-bold text-white cursor-pointer"
          >
            <MicrosoftMark />
            Entrar com Microsoft
          </button>
          <button
            onClick={() => onOpenAuthModal("offline")}
            className="mc-stone-btn flex items-center gap-2 px-4 py-2 text-xs font-bold text-zinc-100 cursor-pointer"
          >
            <PixelGrassIcon className="h-4 w-4" />
            Perfil Offline
          </button>
          <button
            onClick={onOpenAuthScreen}
            className="mc-stone-btn px-3 py-2 text-xs font-bold text-red-300 hover:text-red-200 cursor-pointer"
          >
            Logout
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_270px]">
        <div className="min-w-0 space-y-4">
          <section className="mc-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="mc-font text-sm font-black text-white">
                  Contas Originais (Microsoft)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Verificação de licença na Mojang, renovação automática de
                  token e importação de skin.
                </p>
              </div>
              <span className="border border-white/[0.07] bg-black/25 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300">
                {msAccounts.length}
              </span>
            </div>

            {msAccounts.length === 0 ? (
              <div className="mc-panel-dark p-5 text-center text-xs text-zinc-400">
                Nenhuma conta Microsoft conectada. Clique em{" "}
                <strong className="text-white">Entrar com Microsoft</strong>.
              </div>
            ) : (
              <div className="space-y-2">{msAccounts.map(renderCard)}</div>
            )}
          </section>

          <section className="mc-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="mc-font text-sm font-black text-white">
                  Perfis Offline Locais
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Criados sem Microsoft/Azure, salvos localmente com UUID
                  offline (sem fabricar tokens oficiais).
                </p>
              </div>
              <span className="border border-white/[0.07] bg-black/25 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300">
                {offlineAccounts.length}
              </span>
            </div>

            {offlineAccounts.length === 0 ? (
              <div className="mc-panel-dark p-5 text-center text-xs text-zinc-400">
                Nenhum perfil offline criado. Clique em{" "}
                <strong className="text-white">Perfil Offline</strong>.
              </div>
            ) : (
              <div className="space-y-2">{offlineAccounts.map(renderCard)}</div>
            )}
          </section>
        </div>

        {/* Right 3D Active Account Preview */}
        <aside className="mc-panel flex flex-col items-center justify-between p-4">
          <div className="w-full text-center">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Perfil Selecionado
            </span>
            <h3 className="mc-font mt-1 truncate text-base font-black text-white">
              {activeAccount ? activeAccount.username : "Modo Visitante"}
            </h3>
            <p className="text-[11px] text-[#c084fc]">
              {activeAccount?.kind === "microsoft"
                ? "Conta Oficial Microsoft"
                : activeAccount?.kind === "offline"
                ? "Perfil Offline Local"
                : "Nenhuma conta ativa"}
            </p>
          </div>

          <div className="my-2">
            <SkinPreview
              skin={activeSkin}
              compact
              interactive
              animate={!reduceAnimations}
            />
          </div>

          <p className="text-center text-[10px] text-zinc-500">
            Arraste o personagem para girar em 3D
          </p>
        </aside>
      </div>
    </div>
  );
}
