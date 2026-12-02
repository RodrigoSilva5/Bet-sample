import React, { useState, useEffect } from 'react';
import { sound } from '../utils/audio';
import { formatCPFInput, formatPhoneInput, loginAccount, registerAccount } from '../services/authStorage';
import { formatBRL } from '../utils/provablyFair';
import { LedgerTransaction, PlayerState, UserAccount } from '../types/casino';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  guestSeed?: {
    playerState: PlayerState;
    transactions: LedgerTransaction[];
  };
  onClose: () => void;
  onSuccess: (account: UserAccount, mode: 'login' | 'register') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'register',
  guestSeed,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regCpf, setRegCpf] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const guestBonusTotal = guestSeed
    ? guestSeed.playerState.bonusBalanceCents + guestSeed.playerState.realBalanceCents
    : 5000;

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    sound.playClick();

    const result = loginAccount({
      identifier: loginIdentifier,
      password: loginPassword,
    });

    if (!result.ok) {
      setErrorMsg(result.error);
      return;
    }

    sound.playWin();
    onSuccess(result.account, 'login');
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    sound.playClick();

    if (!acceptedTerms) {
      setErrorMsg('Confirme que você tem +18 anos e aceita os termos de uso.');
      return;
    }

    const result = registerAccount({
      name: regName,
      email: regEmail,
      cpf: regCpf,
      phone: regPhone,
      password: regPassword,
      guestSeed,
    });

    if (!result.ok) {
      setErrorMsg(result.error);
      return;
    }

    sound.playWin();
    onSuccess(result.account, 'register');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-surface-container-lowest/85 backdrop-blur-md"
      />

      <div className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-[28px] sm:rounded-[28px] bg-surface-container p-5 shadow-[0_24px_48px_rgba(0,0,0,0.85)] border border-outline-variant flex flex-col gap-3.5">
        <div className="w-full flex justify-center sm:hidden -mt-2">
          <div className="w-12 h-1.5 rounded-full bg-surface-bright" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-primary-fixed-dim via-primary-container to-secondary-container flex items-center justify-center shadow-[0_4px_14px_rgba(225,29,72,0.45)]">
              <span className="material-symbols-outlined text-on-primary text-[21px] font-bold">
                casino
              </span>
            </div>
            <div>
              <h2 className="font-sora text-[18px] font-extrabold text-on-surface leading-tight">
                {mode === 'login' ? 'Acessar Conta' : 'Salvar Bônus & Registrar'}
              </h2>
              <span className="font-space text-[11px] text-secondary font-semibold">
                {mode === 'login'
                  ? 'Entre com seu e-mail ou CPF'
                  : 'Mantenha seu bônus e avance na Trilha de 7 Dias'}
              </span>
            </div>
          </div>

          <button
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            type="button"
            className="w-9 h-9 rounded-full bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-lowest border border-outline-variant">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setMode('register');
              setErrorMsg(null);
            }}
            className={`h-10 rounded-lg font-space text-[12px] font-bold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-primary-container text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Criar Conta
          </button>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setMode('login');
              setErrorMsg(null);
            }}
            className={`h-10 rounded-lg font-space text-[12px] font-bold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-primary-container text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Já Tenho Conta
          </button>
        </div>

        {/* Bonus Carryover Banner */}
        <div className="px-3.5 py-2.5 rounded-xl bg-secondary-container/10 border border-secondary-container/40 flex items-center gap-2.5">
          <span className="material-symbols-outlined text-secondary text-[22px] shrink-0">emoji_events</span>
          <p className="font-space text-[11px] text-on-surface-variant leading-snug">
            Seu saldo promocional atual de{' '}
            <strong className="text-secondary tabular-nums">{formatBRL(guestBonusTotal)}</strong> e seu progresso na Trilha de 7 Dias serão salvos nesta conta.
          </p>
        </div>

        {/* Error Display */}
        {errorMsg && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-error-container/40 border border-error/40 text-error font-space text-[11px]">
            <span className="material-symbols-outlined text-[16px] shrink-0">error</span>
            <span>{errorMsg}</span>
          </div>
        )}

        {/* LOGIN FORM */}
        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                E-mail ou CPF
              </label>
              <input
                type="text"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="seu@email.com ou 000.000.000-00"
                autoComplete="username"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                Senha
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  autoComplete="current-password"
                  className="w-full h-11 pl-3.5 pr-10 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-on-surface-variant hover:text-secondary cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="mt-1 w-full h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[14px] font-bold shadow-[0_6px_20px_rgba(225,29,72,0.4)] active:scale-95 transition-transform cursor-pointer"
            >
              Entrar na Conta
            </button>
          </form>
        ) : (
          /* REGISTER FORM */
          <form onSubmit={handleRegisterSubmit} className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                Nome Completo
              </label>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Ex: João Pedro Almeida"
                autoComplete="name"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                E-mail
              </label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="seu@email.com"
                autoComplete="email"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                  CPF (Titular PIX)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={regCpf}
                  onChange={(e) => setRegCpf(formatCPFInput(e.target.value))}
                  placeholder="000.000.000-00"
                  maxLength={14}
                  className="w-full h-11 px-3 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none tabular-nums"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                  Telefone / WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={regPhone}
                  onChange={(e) => setRegPhone(formatPhoneInput(e.target.value))}
                  placeholder="(11) 99999-9999"
                  autoComplete="tel"
                  maxLength={15}
                  className="w-full h-11 px-3 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="font-space text-[11px] text-on-surface-variant font-semibold">
                Senha
              </label>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Mín. 6 dígitos"
                  autoComplete="new-password"
                  className="w-full h-11 pl-3.5 pr-9 rounded-xl bg-surface-container-lowest text-on-surface font-space text-[13px] border border-outline-variant focus:border-secondary-container focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 text-on-surface-variant hover:text-secondary cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 accent-primary-container w-4 h-4 rounded cursor-pointer"
              />
              <span className="font-space text-[11px] text-on-surface-variant leading-tight">
                Confirmo ter <strong>+18 anos</strong> e aceito os Termos de Uso e Diretrizes de Jogo Responsável.
              </span>
            </label>

            <button
              type="submit"
              className="mt-1 w-full h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[14px] font-bold shadow-[0_6px_20px_rgba(225,29,72,0.4)] active:scale-95 transition-transform cursor-pointer"
            >
              Salvar Bônus & Criar Conta
            </button>
          </form>
        )}

        <div className="flex items-center justify-center gap-2 text-[11px] font-space text-outline pt-1">
          <span className="material-symbols-outlined text-[14px] text-secondary">lock</span>
          <span>Conexão SSL Segura · Dados salvos no dispositivo</span>
        </div>
      </div>
    </div>
  );
};
