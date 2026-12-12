import React, { useState } from 'react';
import { PlayerState, LedgerTransaction } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { WarmupTrail } from './WarmupTrail';
import {
  getDistinctDaysPlayed,
  isRolloverComplete,
  REQUIRED_DAYS_FOR_WITHDRAWAL,
} from '../services/warmupService';

interface WalletViewProps {
  isAuthenticated: boolean;
  isTestAccount?: boolean;
  player: PlayerState;
  transactions: LedgerTransaction[];
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenProfile: () => void;
  onOpenDeposit: () => void;
  onClaimWarmupDay: () => void;
  onMarkWithdrawAttempted: () => void;
  onGoToGames: () => void;
  onRequestWithdrawal: (amountCents: number) => void;
  onOpenAnalytics?: () => void;
}

export const WalletView: React.FC<WalletViewProps> = ({
  isAuthenticated,
  isTestAccount = false,
  player,
  transactions,
  onOpenAuth,
  onOpenProfile,
  onOpenDeposit,
  onClaimWarmupDay,
  onMarkWithdrawAttempted,
  onGoToGames,
  onRequestWithdrawal,
  onOpenAnalytics,
}) => {
  const [filter, setFilter] = useState<'all' | 'deposit' | 'withdrawal' | 'bet' | 'win'>('all');
  const [withdrawModalOpen, setWithdrawModalOpen] = useState<boolean>(false);
  const [isFirstAttemptNotice, setIsFirstAttemptNotice] = useState<boolean>(false);
  const [withdrawAmount, setWithdrawAmount] = useState<string>('50,00');
  const [isWithdrawing, setIsWithdrawing] = useState<boolean>(false);
  const [withdrawSuccess, setWithdrawSuccess] = useState<boolean>(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [approvedWithdrawReceipt, setApprovedWithdrawReceipt] = useState<{
    amountCents: number;
    pixKey: string;
    protocol: string;
  } | null>(null);

  const rolloverTarget = player.rolloverTargetCents || 0;
  const rolloverWagered = player.rolloverWageredCents || 0;
  const rolloverPct =
    rolloverTarget > 0 ? Math.min(100, Math.round((rolloverWagered / rolloverTarget) * 100)) : 100;
  const rolloverDone = isRolloverComplete(player);

  const distinctDaysPlayed = getDistinctDaysPlayed(player.warmupStreak);
  const daysPct = Math.min(
    100,
    Math.round((distinctDaysPlayed / REQUIRED_DAYS_FOR_WITHDRAWAL) * 100)
  );
  const daysDone = distinctDaysPlayed >= REQUIRED_DAYS_FOR_WITHDRAWAL;

  const canWithdrawNow =
    isAuthenticated &&
    Boolean(player.firstDepositClaimed) &&
    daysDone &&
    rolloverDone &&
    player.realBalanceCents >= 2000;

  const handleOpenSolicitarSaque = () => {
    sound.playClick();
    const firstAttempt = !player.withdrawAttempted;
    setIsFirstAttemptNotice(firstAttempt);
    if (firstAttempt) {
      onMarkWithdrawAttempted();
    }
    setWithdrawError(null);
    setWithdrawSuccess(false);
    setApprovedWithdrawReceipt(null);
    if (player.realBalanceCents >= 2000) {
      setWithdrawAmount((Math.min(player.realBalanceCents, 5000) / 100).toFixed(2).replace('.', ','));
    }
    setWithdrawModalOpen(true);
  };

  const handleWithdrawSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawError(null);

    if (!isAuthenticated || !player.firstDepositClaimed || !daysDone || !rolloverDone) {
      setWithdrawError(
        'Conclua 7 dias distintos de jogo e 100% do rollover para liberar seu saque.'
      );
      return;
    }

    const clean = parseFloat(withdrawAmount.replace(',', '.'));
    if (isNaN(clean) || clean <= 0) {
      setWithdrawError('Informe um valor válido para saque.');
      return;
    }
    const cents = Math.round(clean * 100);
    if (cents < 2000) {
      setWithdrawError('O valor mínimo para saque PIX é R$ 20,00.');
      return;
    }
    if (cents > player.realBalanceCents) {
      setWithdrawError(
        `Saldo real disponível: ${formatBRL(player.realBalanceCents)}. Ajuste o valor solicitado.`
      );
      return;
    }

    sound.playClick();
    setIsWithdrawing(true);
    setTimeout(() => {
      sound.playCashout();
      setIsWithdrawing(false);
      onRequestWithdrawal(cents);
      if (isTestAccount) {
        setApprovedWithdrawReceipt({
          amountCents: cents,
          pixKey: player.pixKey || player.cpfMasked,
          protocol: `PIX-${Date.now().toString(36).toUpperCase()}`,
        });
      } else {
        setWithdrawSuccess(true);
        setTimeout(() => {
          setWithdrawSuccess(false);
          setWithdrawModalOpen(false);
        }, 1500);
      }
    }, 900);
  };

  const filtered = transactions.filter((t) => {
    if (filter === 'all') return true;
    return t.type === filter;
  });

  const renderWithdrawalModal = () => {
    if (!withdrawModalOpen) return null;

    const missingReasons: string[] = [];
    if (!isAuthenticated) {
      missingReasons.push('Crie ou acesse sua conta para vincular sua chave PIX.');
    }
    if (isAuthenticated && !player.firstDepositClaimed) {
      missingReasons.push('Realize seu 1º depósito PIX para ativar a conversão de bônus.');
    }
    if (!daysDone) {
      const remainingDays = REQUIRED_DAYS_FOR_WITHDRAWAL - distinctDaysPlayed;
      missingReasons.push(
        `Jogue em mais ${remainingDays} ${
          remainingDays === 1 ? 'dia de calendário diferente' : 'dias de calendário diferentes'
        } (${distinctDaysPlayed}/${REQUIRED_DAYS_FOR_WITHDRAWAL}).`
      );
    }
    if (!rolloverDone) {
      missingReasons.push(
        isAuthenticated
          ? `Complete 100% da meta de rollover (faltam ${formatBRL(
              Math.max(0, rolloverTarget - rolloverWagered)
            )} em apostas).`
          : 'Complete 100% da meta de rollover do bônus após criar sua conta.'
      );
    }
    if (isAuthenticated && player.firstDepositClaimed && daysDone && rolloverDone && player.realBalanceCents < 2000) {
      missingReasons.push('Saldo Real mínimo para saque PIX é R$ 20,00.');
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
        <div
          className="relative w-full max-w-md max-h-[90vh] overflow-y-auto no-scrollbar rounded-3xl bg-surface-container-low border border-outline-variant p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.85)] flex flex-col gap-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="withdraw-gate-title"
        >
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setApprovedWithdrawReceipt(null);
              setWithdrawModalOpen(false);
            }}
            aria-label="Fechar aviso de saque"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>

          <div className="flex items-start gap-3 pr-10">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                approvedWithdrawReceipt || canWithdrawNow
                  ? 'bg-secondary-container/20 border-secondary-container/50 text-secondary'
                  : 'bg-primary-container/15 border-primary-container/40 text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[24px]">
                {approvedWithdrawReceipt
                  ? 'schedule_send'
                  : canWithdrawNow
                    ? 'verified'
                    : 'lock_clock'}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-space text-[11px] font-bold uppercase tracking-wider text-secondary">
                {approvedWithdrawReceipt
                  ? 'Solicitação Aprovada'
                  : canWithdrawNow
                    ? 'Saque Liberado'
                    : isFirstAttemptNotice
                      ? 'Aviso na 1ª Tentativa de Saque'
                      : 'Regras para Saque do Bônus'}
              </span>
              <h3 id="withdraw-gate-title" className="font-sora text-[18px] font-extrabold text-on-surface leading-tight">
                {approvedWithdrawReceipt
                  ? 'Saque PIX Aprovado!'
                  : canWithdrawNow
                    ? 'Solicitar Saque PIX'
                    : 'Como liberar o saque do seu bônus'}
              </h3>
            </div>
          </div>

          {approvedWithdrawReceipt ? (
            <div className="flex flex-col gap-4">
              <div className="p-4 rounded-2xl bg-secondary-container/10 border border-secondary-container/40 flex flex-col gap-2">
                <p className="font-space text-[13px] text-on-surface leading-relaxed">
                  Seu saque de{' '}
                  <strong className="font-sora text-secondary tabular-nums">
                    {formatBRL(approvedWithdrawReceipt.amountCents)}
                  </strong>{' '}
                  foi aprovado e está na fila de transferência. Aguarde até{' '}
                  <strong className="text-on-surface">30 minutos</strong> para a compensação na sua chave PIX.
                </p>

                <div className="pt-2.5 mt-1 border-t border-outline-variant/50 flex flex-col gap-1.5 text-[12px] font-space">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Chave PIX</span>
                    <span className="font-semibold text-on-surface truncate">
                      {approvedWithdrawReceipt.pixKey}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Prazo estimado</span>
                    <span className="font-semibold text-secondary">Até 30 minutos</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Status no extrato</span>
                    <span className="font-semibold text-on-surface">Pendente de transferência</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-on-surface-variant">Protocolo</span>
                    <span className="font-semibold text-outline tabular-nums">
                      {approvedWithdrawReceipt.protocol}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setApprovedWithdrawReceipt(null);
                  setWithdrawModalOpen(false);
                }}
                className="w-full h-12 rounded-xl bg-secondary-container hover:bg-secondary text-on-secondary font-space text-[13px] font-extrabold uppercase tracking-wider cursor-pointer active:scale-95 transition-all"
              >
                Entendi, Fechar
              </button>
            </div>
          ) : (
            <>
              {!canWithdrawNow && (
                <div className="p-3.5 rounded-2xl bg-secondary-container/10 border border-secondary-container/35 flex flex-col gap-1.5">
                  <span className="font-space text-[12px] font-bold text-on-surface flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-secondary">info</span>
                    Regra cumulativa de desbloqueio:
                  </span>
                  <p className="font-space text-[12px] text-on-surface-variant leading-relaxed">
                    Para sacar o saldo de bônus convertido em dinheiro real, é obrigatório{' '}
                    <strong className="text-on-surface">completar 100% do rollover</strong> e{' '}
                    <strong className="text-on-surface">
                      jogar em {REQUIRED_DAYS_FOR_WITHDRAWAL} dias de calendário diferentes
                    </strong>{' '}
                    (contagem real diária).
                  </p>
                </div>
              )}

              {/* Dual real-time progress trackers */}
              <div className="flex flex-col gap-3 p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/70">
                {/* Requirement 1: 7 Distinct Calendar Days */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[12px] font-space">
                    <span className="font-semibold text-on-surface flex items-center gap-1.5">
                      <span
                        className={`material-symbols-outlined text-[16px] ${
                          daysDone ? 'text-secondary' : 'text-primary'
                        }`}
                      >
                        {daysDone ? 'check_circle' : 'calendar_month'}
                      </span>
                      Dias diferentes jogados
                    </span>
                    <span className="font-bold text-secondary tabular-nums">
                      {distinctDaysPlayed} / {REQUIRED_DAYS_FOR_WITHDRAWAL} dias
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-primary-container to-secondary-container rounded-full transition-all duration-300"
                      style={{ width: `${daysPct}%` }}
                    />
                  </div>
                </div>

                {/* Requirement 2: 100% Rollover */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/40">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px] font-space">
                    <span className="font-semibold text-on-surface flex items-center gap-1.5">
                      <span
                        className={`material-symbols-outlined text-[16px] ${
                          rolloverDone ? 'text-secondary' : 'text-primary'
                        }`}
                      >
                        {rolloverDone ? 'check_circle' : 'bolt'}
                      </span>
                      Rollover do bônus (100%)
                    </span>
                    <span className="font-bold text-secondary tabular-nums">
                      {rolloverTarget > 0
                        ? isAuthenticated
                          ? `${rolloverPct}% (${formatBRL(rolloverWagered)} / ${formatBRL(rolloverTarget)})`
                          : `${rolloverPct}% concluído`
                        : '100%'}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-primary-container to-secondary-container rounded-full transition-all duration-300"
                      style={{ width: `${rolloverPct}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-space text-outline">
                    Contribuição por jogo: 100% no Fortune Tiger e Aviator · 0% nos demais jogos.
                  </span>
                </div>
              </div>

              {canWithdrawNow ? (
            <form onSubmit={handleWithdrawSubmit} className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-[12px] font-space">
                <span className="text-on-surface-variant">
                  Disponível em Saldo Real:{' '}
                  <strong className="text-on-surface tabular-nums">
                    {formatBRL(player.realBalanceCents)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setWithdrawModalOpen(false);
                    onOpenProfile();
                  }}
                  className="text-secondary font-semibold hover:underline cursor-pointer"
                >
                  Alterar Chave PIX
                </button>
              </div>

              <div className="relative flex items-center">
                <span className="absolute left-3.5 font-space text-[13px] text-outline font-bold">
                  R$
                </span>
                <input
                  type="text"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="w-full h-12 pl-10 pr-3 rounded-xl bg-surface-container-lowest text-on-surface font-sora text-[16px] font-bold border border-outline-variant focus:border-secondary-container focus:outline-none tabular-nums"
                  placeholder="20,00"
                />
              </div>

              <span className="text-[11px] font-space text-on-surface-variant">
                Chave PIX: <strong>{player.pixKey || player.cpfMasked}</strong> · Titular:{' '}
                {player.name}
              </span>

              {withdrawError && (
                <div className="flex items-start gap-1.5 px-3 py-2 rounded-xl bg-error-container/40 border border-error/40 text-error font-space text-[11px] leading-snug">
                  <span className="material-symbols-outlined text-[14px] shrink-0 mt-0.5">
                    error
                  </span>
                  <span>{withdrawError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isWithdrawing}
                className="w-full h-12 rounded-xl bg-secondary-container hover:bg-secondary text-on-secondary font-space text-[13px] font-extrabold uppercase tracking-wider cursor-pointer active:scale-95 transition-all"
              >
                {isWithdrawing
                  ? 'Processando Saque PIX...'
                  : withdrawSuccess
                    ? 'Saque PIX Confirmado!'
                    : 'Confirmar Saque PIX'}
              </button>
            </form>
          ) : (
            <div className="flex flex-col gap-3">
              {missingReasons.length > 0 && (
                <div className="flex flex-col gap-1.5 px-3.5 py-2.5 rounded-xl bg-error-container/25 border border-error/30">
                  <span className="font-space text-[11px] font-bold uppercase tracking-wide text-error">
                    Pendências para liberar o saque:
                  </span>
                  <ul className="flex flex-col gap-1 text-[12px] font-space text-on-surface-variant">
                    {missingReasons.map((reason) => (
                      <li key={reason} className="flex items-start gap-1.5">
                        <span className="material-symbols-outlined text-[14px] text-error shrink-0 mt-0.5">
                          close
                        </span>
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                {!isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setWithdrawModalOpen(false);
                      onOpenAuth('register');
                    }}
                    className="flex-1 h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[13px] font-bold cursor-pointer active:scale-95 transition-transform"
                  >
                    Criar Conta Grátis
                  </button>
                ) : !player.firstDepositClaimed ? (
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setWithdrawModalOpen(false);
                      onOpenDeposit();
                    }}
                    className="flex-1 h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[13px] font-bold cursor-pointer active:scale-95 transition-transform"
                  >
                    Depositar via PIX
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setWithdrawModalOpen(false);
                      onGoToGames();
                    }}
                    className="flex-1 h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[13px] font-bold cursor-pointer active:scale-95 transition-transform"
                  >
                    Continuar Jogando
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setWithdrawModalOpen(false);
                  }}
                  className="h-12 px-5 rounded-xl bg-surface-container-high border border-outline-variant text-on-surface font-space text-[13px] font-bold cursor-pointer hover:bg-surface-bright transition-colors"
                >
                  Entendi
                </button>
              </div>
            </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col w-full max-w-3xl mx-auto gap-4 select-none pb-24 md:pb-12 pt-3">
        {renderWithdrawalModal()}

        <div className="rounded-2xl bg-surface-container-low border border-outline-variant p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden min-w-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary-container/15 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[24px] sm:text-[26px]">wallet</span>
            </div>
            <div className="flex flex-col gap-1 min-w-0 flex-1">
              <h2 className="font-sora text-[16px] sm:text-[18px] font-extrabold text-on-surface break-words">
                Carteira de Visitante
              </h2>
              <p className="font-space text-[12px] text-on-surface-variant max-w-md leading-relaxed break-words">
                Você tem{' '}
                <strong className="text-secondary tabular-nums">
                  {formatBRL(player.bonusBalanceCents)}
                </strong>{' '}
                em Bônus de Boas-Vindas. Crie sua conta gratuita para salvar esse saldo, completar 7 dias distintos + 100% do rollover ou depositar via PIX.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onOpenAuth('login');
              }}
              className="flex-1 sm:flex-initial h-11 px-4 rounded-xl bg-surface-container-high border border-outline-variant text-on-surface font-space text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onOpenAuth('register');
              }}
              className="flex-1 sm:flex-initial h-11 px-4 sm:px-5 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-bold shadow-[0_6px_18px_rgba(225,29,72,0.4)] cursor-pointer whitespace-nowrap"
            >
              Salvar Bônus & Criar Conta
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 w-full">
          <div className="p-3 sm:p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col gap-1 min-w-0 overflow-hidden">
            <span className="text-[10.5px] sm:text-[11px] font-space text-on-surface-variant font-semibold truncate">
              Saldo Real (Sacável)
            </span>
            <span className="font-sora text-[14px] sm:text-[22px] font-extrabold text-on-surface tabular-nums truncate">
              {formatBRL(player.realBalanceCents)}
            </span>
            <span className="text-[10.5px] sm:text-[11px] font-space text-outline leading-snug break-words">Disponível após 1º PIX</span>
          </div>

          <div className="p-3 sm:p-4 rounded-2xl bg-surface-container-low border border-secondary-container/40 flex flex-col gap-1 min-w-0 overflow-hidden">
            <span className="text-[10.5px] sm:text-[11px] font-space text-secondary font-semibold truncate">
              Bônus de Boas-Vindas
            </span>
            <span className="font-sora text-[14px] sm:text-[22px] font-extrabold text-secondary tabular-nums truncate">
              {formatBRL(player.bonusBalanceCents)}
            </span>
            <span className="text-[10.5px] sm:text-[11px] font-space text-outline tabular-nums leading-snug break-words">
              {distinctDaysPlayed}/{REQUIRED_DAYS_FOR_WITHDRAWAL} dias · Rollover {rolloverPct}%
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenSolicitarSaque}
          className="w-full h-12 rounded-2xl bg-surface-container-low hover:bg-surface-container-high border border-outline-variant text-on-surface font-space text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <span className="material-symbols-outlined text-[18px] text-secondary">payments</span>
          <span>Solicitar Saque</span>
        </button>

        <WarmupTrail
          player={player}
          isAuthenticated={false}
          onClaimDay={onClaimWarmupDay}
          onOpenDeposit={onOpenDeposit}
          onOpenAuth={() => onOpenAuth('register')}
        />

        {onOpenAnalytics && (
          <div className="pt-2 border-t border-outline-variant/30 flex justify-center">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onOpenAnalytics();
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-space text-outline/75 hover:text-on-surface-variant transition-colors cursor-pointer py-1 px-2"
            >
              <span className="material-symbols-outlined text-[13px]">key</span>
              <span>Acesso técnico · Monitoramento e Testes</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full max-w-4xl mx-auto gap-4 select-none pb-24 md:pb-12 pt-3">
      {renderWithdrawalModal()}

      {/* HEADER */}
      <section className="flex items-center justify-between gap-2 px-1 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary flex items-center justify-center font-bold shrink-0">
            <span className="material-symbols-outlined text-[20px]">wallet</span>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-sora text-[17px] sm:text-[18px] font-extrabold text-on-surface truncate">Minha Carteira</h2>
            <span className="block text-[12px] font-space text-on-surface-variant truncate">{player.name}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenProfile();
            }}
            className="h-10 px-3 rounded-xl bg-surface-container-low text-on-surface font-space text-[12px] font-bold border border-outline-variant hover:border-secondary-container/60 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]">person</span>
            <span>Conta</span>
          </button>
        </div>
      </section>

      {/* DUAL BALANCE DISPLAY CARDS */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 w-full">
        <div className="p-3 sm:p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col gap-1 min-w-0 overflow-hidden">
          <span className="text-[10.5px] sm:text-[11px] font-space text-on-surface-variant font-semibold truncate">
            Saldo Real (Sacável)
          </span>
          <span className="font-sora text-[14px] sm:text-[24px] font-extrabold text-on-surface tabular-nums tracking-tight truncate">
            {formatBRL(player.realBalanceCents)}
          </span>
          <span className="text-[10.5px] sm:text-[11px] font-space text-outline leading-snug break-words">Depósitos PIX e Prêmios Reais</span>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-surface-container-low border border-secondary-container/40 flex flex-col gap-1 min-w-0 overflow-hidden">
          <span className="text-[10.5px] sm:text-[11px] font-space text-secondary font-semibold truncate">
            Saldo de Bônus
          </span>
          <span className="font-sora text-[14px] sm:text-[24px] font-extrabold text-secondary tabular-nums tracking-tight truncate">
            {formatBRL(player.bonusBalanceCents)}
          </span>
          <span className="text-[10.5px] sm:text-[11px] font-space text-outline leading-snug break-words">
            {player.bonusBalanceCents > 0
              ? 'Liberado após 7 dias distintos + 100% rollover'
              : 'Ative 5X no seu depósito PIX'}
          </span>
        </div>
      </div>

      {/* DYNAMIC ROLLOVER & 7-DAY PROGRESS CARD */}
      <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col gap-3 overflow-hidden">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px] font-space">
            <span className="text-on-surface font-semibold">Meta de Rollover do Bônus:</span>
            {rolloverTarget > 0 ? (
              <span className="font-bold text-secondary tabular-nums">
                {formatBRL(rolloverWagered)} / {formatBRL(rolloverTarget)} ({rolloverPct}%)
              </span>
            ) : (
              <span className="font-bold text-secondary">100% Concluído</span>
            )}
          </div>
          <div className="w-full h-2.5 rounded-full bg-surface-container-lowest overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-container to-secondary-container rounded-full transition-all duration-300"
              style={{ width: `${rolloverPct}%` }}
            />
          </div>
          <span className="text-[11px] font-space text-outline">
            Peso de rollover por jogo: Fortune Tiger e Aviator 100% · Demais jogos 0%.
          </span>
        </div>

        <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/50 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px] font-space">
            <span className="text-on-surface font-semibold">Frequência de 7 Dias Distintos:</span>
            <span className="font-bold text-secondary tabular-nums">
              {distinctDaysPlayed} / {REQUIRED_DAYS_FOR_WITHDRAWAL} dias ({daysPct}%)
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-surface-container-lowest overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-container to-secondary-container rounded-full transition-all duration-300"
              style={{ width: `${daysPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 7-DAY WARMUP TRAIL */}
      <WarmupTrail
        player={player}
        isAuthenticated={true}
        onClaimDay={onClaimWarmupDay}
        onOpenDeposit={onOpenDeposit}
        onOpenAuth={() => onOpenAuth('register')}
        compact
      />

      {/* QUICK ACTIONS: DEPOSIT & SIMPLE SOLICITAR SAQUE */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-3 overflow-hidden min-w-0">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="font-sora text-[14px] font-bold text-on-surface">
              Depositar via PIX
            </span>
            <p className="font-space text-[12px] text-on-surface-variant break-words">
              Ative o Multiplicador 5X e libere o acelerador de rollover na Trilha de 7 Dias.
            </p>
          </div>
          <button
            onClick={() => {
              sound.playClick();
              onOpenDeposit();
            }}
            type="button"
            className="w-full h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[13px] font-bold flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(225,29,72,0.4)] active:scale-95 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">add_circle</span>
            <span>Depositar via PIX</span>
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col justify-between gap-3 overflow-hidden min-w-0">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span className="font-sora text-[14px] font-bold text-on-surface">
                Solicitar Saque
              </span>
              <span className="font-space text-[11px] font-bold text-secondary tabular-nums">
                {distinctDaysPlayed}/{REQUIRED_DAYS_FOR_WITHDRAWAL} dias · {rolloverPct}% rollover
              </span>
            </div>
            <p className="font-space text-[12px] text-on-surface-variant break-words">
              {canWithdrawNow
                ? `Saldo real disponível para saque imediato na chave ${player.pixKey || player.cpfMasked}.`
                : 'Consulte o progresso dos 7 dias distintos e do rollover de 100% para liberar seu saque.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenSolicitarSaque}
            className={`w-full h-12 rounded-xl font-space text-[13px] font-bold flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer ${
              canWithdrawNow
                ? 'bg-secondary-container hover:bg-secondary text-on-secondary shadow-[0_6px_20px_rgba(245,158,11,0.35)]'
                : 'bg-surface-container-high hover:bg-surface-bright text-on-surface border border-outline-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">payments</span>
            <span>Solicitar Saque</span>
          </button>
        </div>
      </div>

      {/* TRANSACTION LEDGER TABLE */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="font-sora text-[14px] font-bold text-on-surface">
            Extrato de Transações
          </span>
          <span className="font-space text-[11px] text-outline tabular-nums">
            {filtered.length} Registros
          </span>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'deposit', label: 'Depósitos' },
            { id: 'withdrawal', label: 'Saques' },
            { id: 'bet', label: 'Apostas' },
            { id: 'win', label: 'Ganhos' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => {
                sound.playClick();
                setFilter(f.id as typeof filter);
              }}
              type="button"
              className={`px-3.5 h-9 rounded-xl font-space text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filter === f.id
                  ? 'bg-primary-container text-on-primary'
                  : 'bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="flex flex-col gap-2">
          {filtered.length === 0 ? (
            <div className="p-6 rounded-2xl bg-surface-container-low border border-outline-variant text-center font-space text-[12px] text-outline">
              Nenhuma movimentação registrada ainda.
            </div>
          ) : (
            filtered.map((tx) => {
              const isPositive = tx.type === 'deposit' || tx.type === 'win' || tx.type === 'bonus';
              const typeLabels: Record<string, string> = {
                deposit: 'Depósito PIX',
                withdrawal: 'Saque PIX',
                bet: `Aposta · ${tx.game || 'Cassino'}`,
                win: `Ganho · ${tx.game || 'Cassino'}`,
                bonus: `Bônus · ${tx.game || 'Boas-Vindas'}`,
              };
              const icons: Record<string, string> = {
                deposit: 'arrow_downward',
                withdrawal: 'arrow_upward',
                bet: 'casino',
                win: 'emoji_events',
                bonus: 'redeem',
              };

              return (
                <div
                  key={tx.id}
                  className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2 overflow-hidden"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isPositive
                          ? 'bg-secondary-container/15 text-secondary'
                          : 'bg-primary-container/15 text-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {icons[tx.type] || 'receipt'}
                      </span>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-space text-[13px] font-bold text-on-surface truncate">
                        {typeLabels[tx.type] || tx.type}
                      </span>
                      <span className="text-[11px] font-space text-outline tabular-nums">
                        {new Date(tx.timestamp).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {' · '}
                        Saldo: {formatBRL(tx.balanceAfterCents)}
                        {tx.type === 'withdrawal' && tx.status === 'pending' && (
                          <span className="text-secondary font-semibold">
                            {' · Pendente (até 30 min)'}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`font-sora text-[14px] font-bold tabular-nums shrink-0 ${
                      isPositive ? 'text-secondary' : 'text-primary'
                    }`}
                  >
                    {isPositive ? '+' : '-'}
                    {formatBRL(tx.amountCents)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>

      {onOpenAnalytics && (
        <div className="pt-2 border-t border-outline-variant/30 flex justify-center">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenAnalytics();
            }}
            className="inline-flex items-center gap-1.5 text-[11px] font-space text-outline/75 hover:text-on-surface-variant transition-colors cursor-pointer py-1 px-2"
          >
            <span className="material-symbols-outlined text-[13px]">key</span>
            <span>Acesso técnico · Monitoramento e Testes</span>
          </button>
        </div>
      )}
    </div>
  );
};
