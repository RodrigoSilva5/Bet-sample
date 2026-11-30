import React, { useState, useEffect } from 'react';
import { LedgerTransaction, PlayerState } from '../types/casino';
import { CYBER_AVATARS, updateAccountPassword } from '../services/authStorage';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  player: PlayerState;
  transactions: LedgerTransaction[];
  onUpdateProfile: (updates: Partial<PlayerState>) => void;
  onOpenResponsibleGaming: () => void;
  onLogout: () => void;
  onNotifyToast: (title: string, message: string, type?: 'success' | 'info' | 'warning') => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  userId,
  player,
  transactions,
  onUpdateProfile,
  onOpenResponsibleGaming,
  onLogout,
  onNotifyToast,
}) => {
  const [name, setName] = useState(player.name);
  const [pixKey, setPixKey] = useState(player.pixKey || '');
  const [avatarUrl, setAvatarUrl] = useState(player.avatarUrl);
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(player.name);
      setPixKey(player.pixKey || '');
      setAvatarUrl(player.avatarUrl);
      setShowPwdForm(false);
      setCurPwd('');
      setNewPwd('');
      setPwdError(null);
    }
  }, [isOpen, player]);

  if (!isOpen) return null;

  const totalDeposited = transactions
    .filter((t) => t.type === 'deposit')
    .reduce((acc, t) => acc + t.amountCents, 0);
  const totalWagered = transactions
    .filter((t) => t.type === 'bet')
    .reduce((acc, t) => acc + t.amountCents, 0);
  const totalWon = transactions
    .filter((t) => t.type === 'win')
    .reduce((acc, t) => acc + t.amountCents, 0);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    sound.playClick();
    if (name.trim().length < 3) {
      onNotifyToast('Nome Inválido', 'O nome deve ter pelo menos 3 caracteres.', 'warning');
      return;
    }
    onUpdateProfile({
      name: name.trim(),
      pixKey: pixKey.trim(),
      avatarUrl,
    });
    onNotifyToast('Perfil Atualizado!', 'Seus dados cadastrais e chave PIX foram salvos.', 'success');
    onClose();
  };

  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    sound.playClick();
    const res = updateAccountPassword(userId, curPwd, newPwd);
    if (!res.ok) {
      setPwdError(res.error);
      return;
    }
    setCurPwd('');
    setNewPwd('');
    setShowPwdForm(false);
    onNotifyToast('Senha Alterada!', 'Sua senha de acesso foi atualizada com sucesso.', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-surface-container-lowest/85 backdrop-blur-md"
      />

      <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-[28px] sm:rounded-[28px] bg-surface-container/95 backdrop-blur-2xl p-5 shadow-[0_24px_48px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(255,255,255,0.14)] border border-surface-container-highest/50 flex flex-col gap-3.5">
        <div className="w-full flex justify-center sm:hidden -mt-2">
          <div className="w-12 h-1.5 rounded-full bg-surface-bright" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src={avatarUrl}
              alt={player.name}
              className="w-11 h-11 rounded-full object-cover border-2 border-primary-container shadow-[0_0_14px_rgba(225,29,72,0.4)]"
            />
            <div>
              <h2 className="font-sora text-[17px] font-extrabold text-on-surface leading-tight">
                {player.name}
              </h2>
              <span className="font-space text-[11px] text-on-surface-variant">
                {player.email || 'Conta Verificada'} · CPF {player.cpfMasked}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="w-9 h-9 rounded-full bg-surface-container-high/80 text-on-surface-variant hover:text-on-surface flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-2xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col text-center">
            <span className="font-space text-[10px] text-on-surface-variant uppercase">Depositado</span>
            <span className="font-sora text-[13px] font-bold text-primary tabular-nums">
              {formatBRL(totalDeposited)}
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col text-center">
            <span className="font-space text-[10px] text-on-surface-variant uppercase">Apostado</span>
            <span className="font-sora text-[13px] font-bold text-on-surface tabular-nums">
              {formatBRL(totalWagered)}
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col text-center">
            <span className="font-space text-[10px] text-on-surface-variant uppercase">Ganhos</span>
            <span className="font-sora text-[13px] font-bold text-tertiary-fixed tabular-nums">
              {formatBRL(totalWon)}
            </span>
          </div>
        </div>

        {/* Avatar Picker */}
        <div className="flex flex-col gap-1.5">
          <span className="font-space text-[11px] uppercase text-on-surface-variant font-semibold">
            Escolha seu Avatar
          </span>
          <div className="grid grid-cols-6 gap-2">
            {CYBER_AVATARS.map((av) => {
              const selected = avatarUrl === av.url;
              return (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setAvatarUrl(av.url);
                  }}
                  title={av.label}
                  className={`p-0.5 rounded-full transition-all cursor-pointer ${
                    selected
                      ? 'ring-2 ring-primary-container shadow-[0_0_12px_rgba(245,158,11,0.5)] scale-105'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={av.url} alt={av.label} className="w-full aspect-square rounded-full" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Profile Form */}
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="font-space text-[11px] text-on-surface-variant font-semibold uppercase">
              Nome de Exibição
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-surface-container-highest/40 focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-space text-[11px] text-on-surface-variant font-semibold uppercase">
              Chave PIX para Saque (CPF, E-mail ou Telefone)
            </label>
            <input
              type="text"
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="Sua chave PIX para recebimento"
              className="w-full h-10 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-surface-container-highest/40 focus:border-primary focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-full bg-gradient-to-r from-primary-fixed-dim to-primary-container text-on-primary font-sora text-[13px] font-extrabold uppercase tracking-wider shadow-[0_0_16px_rgba(225,29,72,0.4)] active:scale-95 transition-transform cursor-pointer"
          >
            Salvar Alterações
          </button>
        </form>

        {/* Password Change Collapsible */}
        <div className="flex flex-col gap-2 pt-1 border-t border-surface-container-highest/30">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setShowPwdForm(!showPwdForm);
            }}
            className="flex items-center justify-between py-1.5 text-[12px] font-space text-on-surface-variant hover:text-primary cursor-pointer"
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="material-symbols-outlined text-[16px]">key</span>
              Alterar Senha de Acesso
            </span>
            <span className="material-symbols-outlined text-[18px]">
              {showPwdForm ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {showPwdForm && (
            <form onSubmit={handlePasswordChange} className="flex flex-col gap-2 pb-1">
              {pwdError && (
                <span className="text-[11px] font-space text-error">{pwdError}</span>
              )}
              <input
                type="password"
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
                placeholder="Senha atual"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[12px] border border-surface-container-highest/40 focus:outline-none"
              />
              <input
                type="password"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Nova senha (mín. 6 dígitos)"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[12px] border border-surface-container-highest/40 focus:outline-none"
              />
              <button
                type="submit"
                className="h-9 rounded-xl bg-surface-container-high text-primary font-space text-[12px] font-bold uppercase cursor-pointer"
              >
                Atualizar Senha
              </button>
            </form>
          )}
        </div>

        {/* Footer Actions: Limits & Logout */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
              onOpenResponsibleGaming();
            }}
            className="h-10 rounded-xl bg-surface-container-high/80 text-on-surface font-space text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-surface-bright cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-tertiary-fixed">shield</span>
            <span>Meus Limites</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onLogout();
            }}
            className="h-10 rounded-xl bg-error-container/30 border border-error/30 text-error font-space text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-error-container/50 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">logout</span>
            <span>Sair da Conta</span>
          </button>
        </div>
      </div>
    </div>
  );
};
