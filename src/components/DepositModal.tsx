import React, { useState, useEffect, useRef } from 'react';
import { PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import {
  createPixDeposit,
  checkPixStatus,
  copyTextToClipboard,
  parseBRLInputToCents,
  PixDepositData,
} from '../services/panteraPay';
import {
  formatCPFInput,
  formatPhoneInput,
  isValidCPF,
  isValidPhone,
  normalizePhoneDigits,
} from '../services/authStorage';

interface DepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: PlayerState;
  cpfDigits?: string;
  playerEmail?: string;
  phoneDigits?: string;
  onUpdatePayerDetails?: (details: {
    name: string;
    email: string;
    cpfDigits: string;
    phoneDigits: string;
  }) => void;
  onPendingPixCreated?: (pending: {
    transactionId: string;
    amountCents: number;
    expiresAt?: string;
  }) => void;
  onConfirmDeposit: (amountCents: number, transactionId?: string) => void;
  onCopyPixToast?: (copiedOk: boolean) => void;
}

type DepositStep = 'select_amount' | 'qrcode' | 'confirmed';

export const DepositModal: React.FC<DepositModalProps> = ({
  isOpen,
  onClose,
  player,
  cpfDigits,
  playerEmail,
  phoneDigits,
  onUpdatePayerDetails,
  onPendingPixCreated,
  onConfirmDeposit,
  onCopyPixToast,
}) => {
  const [selectedMethod, setSelectedMethod] = useState<'pix' | 'other'>('pix');
  const [amountCents, setAmountCents] = useState<number>(10000); // R$ 100,00
  const [amountInput, setAmountInput] = useState<string>('100,00');
  const [currentStep, setCurrentStep] = useState<DepositStep>('select_amount');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [pixCopied, setPixCopied] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [apiErrorMeta, setApiErrorMeta] = useState<{ errorCode?: string; diagnosticId?: string } | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  const [payerName, setPayerName] = useState<string>('');
  const [payerEmailInput, setPayerEmailInput] = useState<string>('');
  const [payerCpfInput, setPayerCpfInput] = useState<string>('');
  const [payerPhoneInput, setPayerPhoneInput] = useState<string>('');
  const [editingPayer, setEditingPayer] = useState<boolean>(false);

  const [transactionId, setTransactionId] = useState<string>('');
  const [pixData, setPixData] = useState<PixDepositData | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(900);
  const [pollCount, setPollCount] = useState<number>(0);

  const pollIntervalRef = useRef<number | null>(null);
  const pixInputRef = useRef<HTMLInputElement | null>(null);

  const quickAmounts = [
    { val: 2000, label: '20', sub: 'Mín' },
    { val: 5000, label: '50', sub: 'Básico' },
    { val: 10000, label: '100', sub: 'Popular' },
    { val: 25000, label: '250', sub: '+VIP' },
    { val: 50000, label: '500', sub: 'Max' },
  ];

  const totalPlayableWithBonusCents = player.realBalanceCents + player.bonusBalanceCents;

  const formatCentsForInput = (cents: number): string =>
    (Math.max(0, cents) / 100).toFixed(2).replace('.', ',');

  const selectProgrammaticAmount = (nextCents: number) => {
    const clamped = Math.max(200, Math.min(5000000, Math.round(nextCents)));
    setAmountCents(clamped);
    setAmountInput(formatCentsForInput(clamped));
    setApiError(null);
    setApiErrorMeta(null);
  };

  useEffect(() => {
    if (isOpen) {
      setAmountCents(10000);
      setAmountInput('100,00');
      const resolvedName = player.name && player.name !== 'Visitante' ? player.name : '';
      const resolvedEmail = playerEmail || player.email || '';
      const resolvedCpf = cpfDigits ? formatCPFInput(cpfDigits) : '';
      const rawPhone = phoneDigits || player.phoneDigits || '';
      const resolvedPhone = rawPhone ? formatPhoneInput(rawPhone) : '';

      setPayerName(resolvedName);
      setPayerEmailInput(resolvedEmail);
      setPayerCpfInput(resolvedCpf);
      setPayerPhoneInput(resolvedPhone);

      const allPresentAndValid =
        resolvedName.trim().length >= 3 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(resolvedEmail.trim()) &&
        isValidCPF(resolvedCpf) &&
        isValidPhone(resolvedPhone);
      setEditingPayer(!allPresentAndValid);
    } else {
      setCurrentStep('select_amount');
      setIsGenerating(false);
      setIsVerifying(false);
      setPixCopied(false);
      setApiError(null);
      setApiErrorMeta(null);
      setVerifyFeedback(null);
      setPixData(null);
      setTransactionId('');
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    }
  }, [isOpen, player.name, player.email, player.phoneDigits, cpfDigits, playerEmail, phoneDigits]);

  // Expiration Countdown
  useEffect(() => {
    if (currentStep !== 'qrcode') return;
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [currentStep]);

  // Real-time automatic polling strictly checking gateway transaction status every 3s + on return from bank app
  useEffect(() => {
    if (currentStep !== 'qrcode' || !transactionId) return;

    let localCount = 0;
    let active = true;
    let inFlight = false;

    const verifyNow = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      localCount++;
      setPollCount(localCount);
      try {
        const statusResult = await checkPixStatus(transactionId);
        if (!active) return;
        if (statusResult.isPaid) {
          handlePaymentSuccess(statusResult.redirectUrl);
        } else if (statusResult.isFailed) {
          setVerifyFeedback('Esta cobrança PIX expirou ou foi cancelada. Gere um novo QR Code para depositar.');
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
          }
        }
      } finally {
        inFlight = false;
      }
    };

    pollIntervalRef.current = window.setInterval(() => {
      void verifyNow();
    }, 3000);

    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        void verifyNow();
      }
    };
    window.addEventListener('focus', handleResumeCheck);
    document.addEventListener('visibilitychange', handleResumeCheck);

    return () => {
      active = false;
      window.removeEventListener('focus', handleResumeCheck);
      document.removeEventListener('visibilitychange', handleResumeCheck);
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [currentStep, transactionId]);

  const handleAmountTextChange = (raw: string) => {
    const sanitized = raw.replace(/[^\d.,]/g, '');
    setAmountInput(sanitized);
    setApiError(null);
    setApiErrorMeta(null);
    setAmountCents(parseBRLInputToCents(sanitized));
  };

  const handleGeneratePix = async () => {
    sound.playClick();
    setApiError(null);
    setApiErrorMeta(null);

    if (amountCents < 200) {
      setApiError('O valor mínimo para transação é de R$ 2,00.');
      return;
    }
    if (amountCents > 5000000) {
      setApiError('O valor máximo por depósito PIX é de R$ 50.000,00.');
      return;
    }

    const cleanName = payerName.trim().replace(/\s+/g, ' ');
    const cleanEmail = payerEmailInput.trim().toLowerCase();
    const cleanCpf = payerCpfInput.replace(/\D/g, '');
    const cleanPhone = normalizePhoneDigits(payerPhoneInput);

    if (cleanName.length < 3) {
      setEditingPayer(true);
      setApiError('Informe o nome completo do titular para gerar o PIX.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setEditingPayer(true);
      setApiError('Informe um e-mail válido para emissão do PIX.');
      return;
    }
    if (!isValidCPF(cleanCpf)) {
      setEditingPayer(true);
      setApiError('Informe um CPF válido (11 dígitos) para gerar o PIX.');
      return;
    }
    if (!isValidPhone(cleanPhone)) {
      setEditingPayer(true);
      setApiError('Informe um telefone/WhatsApp válido com DDD (10 ou 11 dígitos).');
      return;
    }

    onUpdatePayerDetails?.({
      name: cleanName,
      email: cleanEmail,
      cpfDigits: cleanCpf,
      phoneDigits: cleanPhone,
    });
    setEditingPayer(false);
    setIsGenerating(true);

    try {
      const response = await createPixDeposit(amountCents, {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        document: cleanCpf,
      });

      if (!response.success) {
        setApiError(response.error);
        setApiErrorMeta(
          response.diagnosticId || response.errorCode
            ? { errorCode: response.errorCode, diagnosticId: response.diagnosticId }
            : null
        );
        return;
      }

      setTransactionId(response.transactionId);
      setPixData(response.pix);
      onPendingPixCreated?.({
        transactionId: response.transactionId,
        amountCents,
        expiresAt: response.pix.expiresAt,
      });
      const parsedExpiry = response.pix.expiresAt ? Date.parse(response.pix.expiresAt) : NaN;
      const computedSecs = Number.isFinite(parsedExpiry)
        ? Math.max(60, Math.min(3600, Math.round((parsedExpiry - Date.now()) / 1000)))
        : 900;
      setSecondsRemaining(computedSecs);
      setPollCount(0);
      setPixCopied(false);
      setVerifyFeedback(null);
      setCurrentStep('qrcode');
    } catch {
      setApiError('Falha de conexão ao gerar cobrança PIX. Tente novamente.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyPix = async () => {
    if (!pixData?.code) return;
    sound.playClick();
    const ok = await copyTextToClipboard(pixData.code, pixInputRef.current);
    if (ok) {
      setPixCopied(true);
      onCopyPixToast?.(true);
      setTimeout(() => setPixCopied(false), 2800);
    } else {
      pixInputRef.current?.focus();
      pixInputRef.current?.select();
      onCopyPixToast?.(false);
    }
  };

  const handleManualVerify = async () => {
    if (!transactionId) return;
    sound.playClick();
    setIsVerifying(true);
    setVerifyFeedback(null);

    const statusResult = await checkPixStatus(transactionId);
    setIsVerifying(false);

    if (statusResult.isPaid) {
      handlePaymentSuccess(statusResult.redirectUrl);
    } else {
      setVerifyFeedback(
        'Pagamento ainda não compensado pelo banco. Conclua o PIX no app do seu banco e aguarde alguns segundos.'
      );
    }
  };

  const handlePaymentSuccess = (redirectUrl?: string) => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    sound.playWin();
    setCurrentStep('confirmed');
    onConfirmDeposit(amountCents, transactionId || undefined);

    if (redirectUrl) {
      setTimeout(() => {
        window.location.href = redirectUrl;
      }, 1500);
      return;
    }

    setTimeout(() => {
      onClose();
    }, 2800);
  };

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-surface-container-lowest/80 backdrop-blur-md transition-opacity"
      ></div>

      <div className="relative z-10 w-full max-w-lg max-h-[92vh] overflow-y-auto no-scrollbar rounded-t-[28px] sm:rounded-[28px] bg-surface-container/95 backdrop-blur-2xl p-5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.85),inset_0_1px_1px_0_rgba(255,255,255,0.14)] border border-surface-container-highest/50 flex flex-col gap-3.5">
        <div className="w-full flex justify-center sm:hidden -mt-2">
          <div className="w-12 h-1.5 rounded-full bg-surface-bright shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.2)]"></div>
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <h1 className="font-sora text-[18px] text-on-surface font-extrabold tracking-tight">
              {currentStep === 'qrcode'
                ? 'Pague com PIX'
                : currentStep === 'confirmed'
                ? 'Depósito Aprovado!'
                : 'Depósito Rápido PIX'}
            </h1>
            <span className="font-space text-[12px] text-on-surface-variant leading-snug">
              {currentStep === 'qrcode'
                ? 'Escaneie o QR Code ou use o Pix Copia e Cola'
                : currentStep === 'confirmed'
                ? 'Saldo creditado instantaneamente na sua conta'
                : 'Crédito imediato via PIX · Sem taxas'}
            </span>
          </div>
          <button
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            aria-label="Fechar janela de depósito"
            className="w-11 h-11 shrink-0 rounded-full bg-surface-container-high/80 text-on-surface-variant hover:text-on-surface flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Current Balance Mini HUD */}
        <div className="flex items-center justify-between px-4 py-2 rounded-full bg-surface-container-lowest/80 shadow-[inset_0_1px_1px_0_rgba(255,255,255,0.06)] border border-surface-container-highest/30">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[18px]">account_balance_wallet</span>
            <span className="font-space text-[12px] text-on-surface-variant">Saldo Disponível:</span>
          </div>
          <span className="font-sora text-[15px] text-primary font-bold tabular-nums">
            {formatBRL(totalPlayableWithBonusCents)}
          </span>
        </div>

        {/* ================= STEP 1: SELECT AMOUNT ================= */}
        {currentStep === 'select_amount' && (
          <>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-surface-container-lowest/80 border border-surface-container-highest/30">
              <button
                onClick={() => {
                  sound.playClick();
                  setSelectedMethod('pix');
                }}
                className={`min-h-[48px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl transition-all cursor-pointer ${
                  selectedMethod === 'pix'
                    ? 'bg-surface-container-high text-on-surface border border-primary/40 shadow-[0_0_16px_rgba(225,29,72,0.2)]'
                    : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                }`}
                type="button"
              >
                <span className={`material-symbols-outlined text-[19px] ${selectedMethod === 'pix' ? 'text-primary' : ''}`}>
                  qr_code_2
                </span>
                <div className="flex flex-col items-start leading-tight">
                  <span className="font-space text-[12px] font-bold">PIX</span>
                  <span className="font-space text-[10px] text-secondary font-semibold">Instantâneo</span>
                </div>
              </button>

              <button
                onClick={() => {
                  sound.playClick();
                  setSelectedMethod('other');
                }}
                className={`min-h-[48px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl transition-all cursor-pointer ${
                  selectedMethod === 'other'
                    ? 'bg-surface-container-high text-on-surface border border-outline-variant shadow-[0_0_12px_rgba(0,0,0,0.3)]'
                    : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                }`}
                type="button"
              >
                <span className="material-symbols-outlined text-[19px]">credit_card</span>
                <div className="flex flex-col items-start leading-tight">
                  <span className="font-space text-[12px] font-bold">Cartões</span>
                  <span className="font-space text-[10px] text-on-surface-variant">Crédito/Débito</span>
                </div>
              </button>
            </div>

            {selectedMethod === 'other' && (
              <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest/80 border border-secondary/30 text-on-surface-variant font-space text-[11px] leading-snug">
                <span className="material-symbols-outlined text-[16px] text-secondary shrink-0 mt-0.5">info</span>
                <span>
                  Pagamentos via cartão estão em manutenção. Utilize <strong className="text-on-surface">PIX</strong> para liberação imediata e bônus de 500%.
                </span>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between font-space text-[11px] text-on-surface-variant uppercase font-semibold">
                <span>Valor do Aporte</span>
                <span className="text-primary font-bold">Mín: R$ 2,00</span>
              </div>
              <div className="relative flex items-center justify-between px-4 py-2.5 rounded-2xl bg-surface-container-lowest/90 shadow-[inset_0_2px_6px_rgba(0,0,0,0.7)] border border-surface-container-highest/30">
                <div className="flex items-baseline gap-1.5 flex-1 min-w-0">
                  <span className="font-sora text-[20px] text-on-surface-variant font-bold">R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => handleAmountTextChange(e.target.value)}
                    onBlur={() => setAmountInput(formatCentsForInput(amountCents))}
                    className="w-full bg-transparent font-sora text-[30px] font-bold text-primary tabular-nums tracking-tight focus:outline-none drop-shadow-[0_0_12px_rgba(225,29,72,0.3)]"
                  />
                </div>
                <div className="flex items-center gap-1 bg-surface-container/60 rounded-full p-1 border border-surface-container-highest/30 shrink-0">
                  <button
                    onClick={() => {
                      sound.playClick();
                      selectProgrammaticAmount(Math.max(200, amountCents - 1000));
                    }}
                    className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[18px]">remove</span>
                  </button>
                  <button
                    onClick={() => {
                      sound.playClick();
                      selectProgrammaticAmount(amountCents + 1000);
                    }}
                    className="w-8 h-8 rounded-full bg-surface-container-high text-primary flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                    type="button"
                  >
                    <span className="material-symbols-outlined text-[18px]">add</span>
                  </button>
                </div>
              </div>
            </div>

            {apiError && (
              <div className="flex flex-col gap-1.5 px-3 py-2.5 rounded-xl bg-error-container/40 border border-error/40 text-error font-space text-[11px] leading-snug">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">error</span>
                  <span>{apiError}</span>
                </div>
                {apiErrorMeta && (apiErrorMeta.diagnosticId || apiErrorMeta.errorCode) && (
                  <div className="flex items-center justify-between gap-2 pl-6 pt-0.5 text-[10px] font-mono text-error/80">
                    <span>
                      {apiErrorMeta.diagnosticId ? `Ref: ${apiErrorMeta.diagnosticId}` : ''}
                      {apiErrorMeta.diagnosticId && apiErrorMeta.errorCode ? ' · ' : ''}
                      {apiErrorMeta.errorCode || ''}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-5 gap-1.5">
              {quickAmounts.map((q) => {
                const isSelected = amountCents === q.val;
                return (
                  <button
                    key={q.val}
                    onClick={() => {
                      sound.playClick();
                      selectProgrammaticAmount(q.val);
                    }}
                    className={`min-h-[44px] flex flex-col items-center justify-center py-2 px-1 rounded-xl transition-all active:scale-95 border cursor-pointer ${
                      isSelected
                        ? 'bg-gradient-to-b from-primary-fixed-dim to-primary-container text-on-primary border-primary shadow-[0_0_16px_rgba(225,29,72,0.35)]'
                        : 'bg-surface-container-high/60 text-on-surface border-surface-container-highest/30 hover:border-surface-container-highest'
                    }`}
                    type="button"
                  >
                    <span className="font-space text-[13px] font-bold tabular-nums">{q.label}</span>
                    <span className={`text-[10px] font-space ${isSelected ? 'text-on-primary/90 font-bold' : 'text-on-surface-variant'}`}>
                      {q.sub}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-surface-container-lowest/90 border border-secondary/35 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-secondary-container/15 border border-secondary/30 text-secondary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[18px]">bolt</span>
                  </div>
                  <div className="flex flex-col leading-tight">
                    <span className="font-sora text-[13px] text-on-surface font-extrabold">
                      Multiplicador <span className="text-secondary">500% (5X)</span>
                    </span>
                    <span className="font-space text-[11px] text-on-surface-variant">
                      {player.firstDepositClaimed ? 'Bônus Recarga Ativo' : '1º Depósito Ativo'} · Liberação via Rollover
                    </span>
                  </div>
                </div>
              </div>

              <div className="h-px w-full bg-outline-variant/60"></div>

              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="font-space text-[10px] text-on-surface-variant">Você deposita</span>
                  <span className="font-sora text-[12px] sm:text-[13px] font-bold text-on-surface tabular-nums">
                    {formatBRL(amountCents)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-space text-[10px] text-on-surface-variant">Bônus +400%</span>
                  <span className="font-sora text-[12px] sm:text-[13px] font-bold text-secondary tabular-nums">
                    +{formatBRL(amountCents * 4)}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 text-right">
                  <span className="font-space text-[10px] text-on-surface-variant">Banca Total (5X)</span>
                  <span className="font-sora text-[12px] sm:text-[13px] font-extrabold text-primary tabular-nums">
                    {formatBRL(amountCents * 5)}
                  </span>
                </div>
              </div>

              <p className="font-space text-[11px] text-on-surface-variant leading-snug">
                Deposite <strong className="text-on-surface tabular-nums">{formatBRL(amountCents)}</strong> e jogue com{' '}
                <strong className="text-secondary font-bold tabular-nums">{formatBRL(amountCents * 5)}</strong> direto nos jogos.
              </p>
            </div>

            {/* Registered Payer Data Card (Name, CPF, Phone, Email) */}
            <div className="rounded-2xl bg-surface-container-lowest/90 border border-surface-container-highest/40 p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="material-symbols-outlined text-[16px] text-secondary shrink-0">badge</span>
                  <span className="font-space text-[11px] font-bold text-on-surface uppercase tracking-wide truncate">
                    Titular do PIX (Dados da Conta)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setEditingPayer((prev) => !prev);
                  }}
                  className="font-space text-[11px] font-bold text-secondary hover:underline cursor-pointer shrink-0"
                >
                  {editingPayer ? 'Ocultar' : 'Editar'}
                </button>
              </div>

              {!editingPayer ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-space text-on-surface-variant">
                  <span className="text-on-surface font-semibold">{payerName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">CPF {payerCpfInput}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{payerPhoneInput}</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  <input
                    type="text"
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Nome completo do titular"
                    className="w-full h-9 px-3 rounded-xl bg-surface-container text-on-surface font-space text-[12px] border border-outline-variant focus:border-secondary focus:outline-none"
                  />
                  <input
                    type="email"
                    value={payerEmailInput}
                    onChange={(e) => setPayerEmailInput(e.target.value)}
                    placeholder="E-mail"
                    className="w-full h-9 px-3 rounded-xl bg-surface-container text-on-surface font-space text-[12px] border border-outline-variant focus:border-secondary focus:outline-none"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={payerCpfInput}
                    onChange={(e) => setPayerCpfInput(formatCPFInput(e.target.value))}
                    placeholder="CPF: 000.000.000-00"
                    maxLength={14}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container text-on-surface font-space text-[12px] border border-outline-variant focus:border-secondary focus:outline-none tabular-nums"
                  />
                  <input
                    type="tel"
                    inputMode="tel"
                    value={payerPhoneInput}
                    onChange={(e) => setPayerPhoneInput(formatPhoneInput(e.target.value))}
                    placeholder="Telefone: (11) 99999-9999"
                    maxLength={15}
                    className="w-full h-9 px-3 rounded-xl bg-surface-container text-on-surface font-space text-[12px] border border-outline-variant focus:border-secondary focus:outline-none tabular-nums"
                  />
                </div>
              )}
            </div>

            <button
              disabled={isGenerating}
              onClick={() => {
                if (selectedMethod === 'other') {
                  setSelectedMethod('pix');
                }
                handleGeneratePix();
              }}
              className="w-full h-14 rounded-full font-sora text-[14px] sm:text-[15px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 bg-gradient-to-r from-primary-fixed-dim via-primary-container to-primary text-on-primary shadow-[0_0_28px_rgba(225,29,72,0.35),inset_0_1px_2px_rgba(255,255,255,0.6)] active:scale-95 transition-all cursor-pointer"
              type="button"
            >
              {isGenerating ? (
                <>
                  <span className="material-symbols-outlined text-[22px] animate-spin">progress_activity</span>
                  <span>GERANDO CÓDIGO PIX...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-[22px]">qr_code_scanner</span>
                  <span>
                    {selectedMethod === 'other'
                      ? `USAR PIX DE ${formatBRL(amountCents)}`
                      : `GERAR PIX DE ${formatBRL(amountCents)}`}
                  </span>
                </>
              )}
            </button>
          </>
        )}

        {/* ================= STEP 2: QR CODE & PAYMENT SCREEN ================= */}
        {currentStep === 'qrcode' && pixData && (
          <div className="flex flex-col items-center gap-3 py-1">
            <div className="w-full flex items-center justify-between px-4 py-2.5 rounded-2xl bg-surface-container-lowest/90 border border-primary/40 shadow-[0_0_16px_rgba(225,29,72,0.2)]">
              <div className="flex flex-col">
                <span className="text-[10px] font-space uppercase text-on-surface-variant font-bold">
                  Valor a Pagar:
                </span>
                <span className="font-sora text-[22px] font-extrabold text-primary tabular-nums">
                  {formatBRL(amountCents)}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[10px] font-space uppercase text-on-surface-variant font-bold">
                  Expira em:
                </span>
                <span className="font-mono text-[14px] font-bold text-tertiary-fixed tabular-nums flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px]">timer</span>
                  {formatCountdown(secondsRemaining)}
                </span>
              </div>
            </div>

            <div className="relative p-3.5 rounded-2xl bg-white shadow-[0_0_30px_rgba(225,29,72,0.35)] flex flex-col items-center justify-center">
              <img
                src={pixData.image}
                alt="QR Code PIX"
                className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
              />
              <span className="text-[10px] font-space text-slate-800 font-bold mt-1">
                Aponte a câmera do aplicativo do seu banco
              </span>
            </div>

            <div className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-primary-container/10 border border-primary/30">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary-container opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-secondary-container"></span>
              </span>
              <span className="font-space text-[11px] font-bold text-primary tracking-wide">
                Aguardando pagamento no banco... (Verificação {pollCount + 1})
              </span>
            </div>

            <div className="w-full flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-secondary-container/15 border border-secondary-container/40 text-secondary">
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">warning</span>
              <div className="flex flex-col gap-0.5">
                <span className="font-space text-[12px] font-bold text-on-surface">
                  Não feche esta tela!
                </span>
                <span className="font-space text-[11px] text-on-surface-variant leading-snug">
                  Mantenha esta janela aberta até a confirmação automática do seu pagamento PIX.
                </span>
              </div>
            </div>

            <div className="w-full flex flex-col gap-1.5 p-3 rounded-2xl bg-surface-container-lowest border border-surface-container-highest/40">
              <div className="flex items-center justify-between text-[11px] font-space text-on-surface-variant font-semibold">
                <span>PIX Copia e Cola:</span>
                <span className="text-[10px] text-primary font-bold">Toque para selecionar</span>
              </div>
              <input
                ref={pixInputRef}
                type="text"
                readOnly
                value={pixData.code}
                onClick={(e) => {
                  e.currentTarget.focus();
                  e.currentTarget.select();
                }}
                aria-label="Código PIX Copia e Cola"
                className="w-full px-3 py-2.5 rounded-xl bg-surface-container/80 border border-surface-container-highest/40 font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none select-all"
              />
              <button
                onClick={handleCopyPix}
                className={`w-full h-11 rounded-xl border font-space text-[12px] font-bold uppercase tracking-wider flex items-center justify-center gap-2 active:scale-98 transition-all cursor-pointer ${
                  pixCopied
                    ? 'bg-primary-container text-on-primary border-primary shadow-[0_0_16px_rgba(225,29,72,0.45)]'
                    : 'bg-primary-container/20 hover:bg-primary-container/30 border-primary/40 text-primary'
                }`}
                type="button"
              >
                <span className="material-symbols-outlined text-[16px]">
                  {pixCopied ? 'check' : 'content_copy'}
                </span>
                <span>{pixCopied ? 'CÓDIGO PIX COPIADO!' : 'COPIAR CÓDIGO PIX'}</span>
              </button>
            </div>

            {verifyFeedback && (
              <div className="w-full flex items-start gap-2 px-3 py-2 rounded-xl bg-tertiary-container/20 border border-tertiary/30 text-tertiary-fixed font-space text-[11px]">
                <span className="material-symbols-outlined text-[15px] shrink-0 mt-0.5">info</span>
                <span>{verifyFeedback}</span>
              </div>
            )}

            <div className="w-full flex flex-col gap-2 pt-1">
              <button
                disabled={isVerifying}
                onClick={handleManualVerify}
                className="w-full h-12 rounded-full font-sora text-[14px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 bg-gradient-to-r from-tertiary-fixed-dim to-secondary-container text-surface-container-lowest shadow-[0_0_20px_rgba(245,158,11,0.4)] active:scale-95 transition-all cursor-pointer"
                type="button"
              >
                {isVerifying ? (
                  <>
                    <span className="material-symbols-outlined text-[18px] animate-spin">sync</span>
                    <span>VERIFICANDO NO BANCO...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[18px]">verified</span>
                    <span>JÁ PAGUEI • VALIDAR AGORA</span>
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  sound.playClick();
                  setCurrentStep('select_amount');
                }}
                className="w-full py-2 text-center font-space text-[11px] text-on-surface-variant hover:text-on-surface underline cursor-pointer"
                type="button"
              >
                Alterar valor ou método de depósito
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 3: PAYMENT CONFIRMED ================= */}
        {currentStep === 'confirmed' && (
          <div className="flex flex-col items-center justify-center text-center py-6 gap-3 animate-fade-in">
            <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-primary-fixed-dim via-primary-container to-tertiary-fixed text-surface-container-lowest flex items-center justify-center shadow-[0_0_40px_rgba(225,29,72,0.45)] animate-bounce">
              <span className="material-symbols-outlined text-[44px] font-black">check</span>
            </div>

            <div className="flex flex-col gap-1">
              <h2 className="font-sora text-[22px] font-black text-on-surface tracking-tight">
                DEPÓSITO CONFIRMADO!
              </h2>
              <span className="font-sora text-[28px] font-black text-secondary tabular-nums">
                +{formatBRL(amountCents)}
              </span>
              <p className="font-space text-[12px] text-on-surface-variant max-w-xs mt-1">
                Seu pagamento PIX foi processado e creditado com sucesso na sua banca!
              </p>
            </div>

            <div className="mt-2 px-4 py-2 rounded-xl bg-surface-container-lowest border border-secondary/35 text-secondary text-[12px] font-space font-bold flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">celebration</span>
              <span>BÔNUS DE 500% (5X) APLICADO NA BANCA</span>
            </div>

            <button
              onClick={() => {
                sound.playClick();
                onClose();
              }}
              className="mt-3 w-full h-12 rounded-full bg-surface-container-high text-on-surface font-space text-[13px] font-bold uppercase tracking-wider hover:bg-surface-bright cursor-pointer"
              type="button"
            >
              CONTINUAR JOGANDO
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1 text-center text-[10px] font-space text-on-surface-variant/80">
          <div className="flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px] text-secondary">lock</span>
            <span>Conexão SSL Segura</span>
          </div>
          <span aria-hidden="true">·</span>
          <div className="flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px] text-secondary">verified_user</span>
            <span>PIX Instantâneo</span>
          </div>
          <span aria-hidden="true">·</span>
          <div className="flex items-center gap-1">
            <span className="material-symbols-outlined text-[14px] text-primary">shield</span>
            <span>+18</span>
          </div>
        </div>
      </div>
    </div>
  );
};
