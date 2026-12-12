import React, { useState } from 'react';
import { usePWAInstall } from '../utils/usePWAInstall';
import { copyTextToClipboard } from '../services/panteraPay';
import { sound } from '../utils/audio';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccessToast?: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  isOpen,
  onClose,
  onSuccessToast,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    sound.playClick();
    setInstalling(true);
    const success = await install();
    setInstalling(false);
    if (success) {
      onSuccessToast?.();
      onClose();
    } else {
      setShowManualSteps(true);
    }
  };

  const handleCopyInstallUrl = async () => {
    sound.playClick();
    const ok = await copyTextToClipboard(window.location.origin);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="fixed inset-0 bg-surface-container-lowest/80 backdrop-blur-md" />

      <div className="relative z-10 w-full max-w-sm rounded-[28px] bg-surface-container/95 backdrop-blur-2xl p-5 shadow-[0_24px_48px_rgba(0,0,0,0.85)] border border-surface-container-highest/60 flex flex-col gap-3.5 text-center items-center max-h-[90vh] overflow-y-auto no-scrollbar">
        <img
          src="/assets/aistudio/IMG-20261205-WA0088_19867343.jpg"
          alt="Logo 89R"
          className="w-16 h-16 rounded-2xl object-cover border border-amber-400/60 shadow-[0_0_24px_rgba(245,158,11,0.35)]"
        />

        <div className="flex flex-col">
          <h2 className="font-sora text-[18px] font-extrabold text-on-surface">
            Instalar 89R
          </h2>
          <span className="text-[12px] font-space text-primary font-medium mt-0.5">
            Aplicativo Nativo na Tela Inicial
          </span>
        </div>

        <p className="font-space text-[12px] text-on-surface-variant leading-relaxed">
          Instale o 89R diretamente no seu celular ou computador para jogar em tela cheia, com respostas ultra-rápidas e acesso instantâneo com um toque.
        </p>

        <div className="grid grid-cols-3 gap-2 w-full py-1 text-center">
          <div className="p-2 rounded-xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col items-center">
            <span className="material-symbols-outlined text-primary text-[18px]">fullscreen</span>
            <span className="text-[10px] font-space text-on-surface font-bold mt-1">Tela Cheia</span>
          </div>
          <div className="p-2 rounded-xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col items-center">
            <span className="material-symbols-outlined text-tertiary-fixed text-[18px]">bolt</span>
            <span className="text-[10px] font-space text-on-surface font-bold mt-1">Mais Rápido</span>
          </div>
          <div className="p-2 rounded-xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col items-center">
            <span className="material-symbols-outlined text-secondary text-[18px]">offline_bolt</span>
            <span className="text-[10px] font-space text-on-surface font-bold mt-1">Offline Sync</span>
          </div>
        </div>

        {isInstalled ? (
          <div className="w-full p-3 rounded-2xl bg-primary-container/20 border border-primary/40 text-primary font-space text-[12px] font-bold">
            ✓ Aplicativo já instalado no seu dispositivo!
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={handleInstallClick}
            disabled={installing}
            className="w-full h-12 rounded-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-primary text-on-primary font-sora text-[13px] font-bold uppercase tracking-wider shadow-[0_0_24px_rgba(225,29,72,0.4)] active:scale-95 transition-transform flex items-center justify-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">download</span>
            <span>{installing ? 'INSTALANDO...' : 'INSTALAR APLICATIVO AGORA'}</span>
          </button>
        ) : isIOS ? (
          <div className="w-full p-3.5 rounded-2xl bg-surface-container-lowest border border-surface-container-highest/40 flex flex-col text-left gap-1.5 text-[11px] font-space text-on-surface-variant">
            <span className="font-bold text-on-surface text-[12px] flex items-center gap-1">
              <span className="material-symbols-outlined text-[16px] text-primary">phone_iphone</span>
              Como instalar no iPhone / iPad:
            </span>
            <span>1. Toque no botão <strong>Compartilhar</strong> na barra inferior do Safari.</span>
            <span>2. Role para baixo e toque em <strong>&quot;Adicionar à Tela de Início&quot;</strong>.</span>
            <span>3. Toque em <strong>Adicionar</strong> no canto superior direito.</span>
          </div>
        ) : (
          <div className="w-full flex flex-col gap-2">
            {showManualSteps || isInIframe ? (
              <div className="w-full p-3.5 rounded-2xl bg-surface-container-lowest border border-primary/30 flex flex-col text-left gap-2 text-[11px] font-space text-on-surface-variant">
                <span className="font-bold text-primary text-[12px] flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">install_mobile</span>
                  {isInIframe ? 'Abra no navegador para instalar:' : 'Instalação pelo Navegador:'}
                </span>
                {isInIframe ? (
                  <>
                    <span className="leading-snug break-words">
                      Nesta visualização embutida o navegador bloqueia o prompt nativo. Abra o link direto no Chrome ou Safari para instalar:
                    </span>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => sound.playClick()}
                        className="h-10 px-2 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[11.5px] font-extrabold flex items-center justify-center gap-1 cursor-pointer truncate"
                      >
                        <span className="material-symbols-outlined text-[15px] shrink-0">open_in_new</span>
                        <span className="truncate">Abrir Fora</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyInstallUrl}
                        className="h-10 px-2 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant text-on-surface font-space text-[11.5px] font-bold flex items-center justify-center gap-1 cursor-pointer truncate"
                      >
                        <span className="material-symbols-outlined text-[15px] shrink-0">
                          {copiedLink ? 'check' : 'content_copy'}
                        </span>
                        <span className="truncate">{copiedLink ? 'Copiado!' : 'Copiar Link'}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span>1. Abra o menu do navegador (três pontinhos no canto superior).</span>
                    <span>2. Selecione <strong>&quot;Instalar aplicativo&quot;</strong> ou <strong>&quot;Adicionar à tela inicial&quot;</strong>.</span>
                  </>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setShowManualSteps(true);
                }}
                className="w-full h-12 rounded-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-primary text-on-primary font-sora text-[13px] font-bold uppercase tracking-wider shadow-[0_0_24px_rgba(225,29,72,0.4)] active:scale-95 transition-transform flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">add_to_home_screen</span>
                <span>ADICIONAR À TELA INICIAL</span>
              </button>
            )}
            <span className="text-[10px] font-space text-outline">
              Compatível com Android, iOS, Windows e Mac
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onClose();
          }}
          className="text-on-surface-variant hover:text-on-surface font-space text-[12px] transition-colors cursor-pointer pt-1"
        >
          Agora Não
        </button>
      </div>
    </div>
  );
};
