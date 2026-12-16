import React, { useEffect, useMemo, useState } from 'react';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import {
  getTelemetryKpis,
  MONTE_CARLO_BENCHMARK,
  TelemetryDashboardState,
} from '../services/telemetryService';
import { WinTier } from '../game/types';
import {
  HIGH_VARIANCE_DRY_SPELL_CAP,
  HIGH_VARIANCE_TARGET_SIGMA,
  ResolvedRtpState,
  resolveDynamicRtpState,
} from '../utils/rtpPolicy';

interface AnalyticsAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  auditToken: string | null;
  onAuditTokenChange: (token: string | null) => void;
  telemetry: TelemetryDashboardState;
  dynamicRtpState?: ResolvedRtpState;
  rolloverWageredCents: number;
  rolloverTargetCents: number;
  withdrawableBalanceCents: number;
  lockedBalanceCents: number;
  onResetTelemetry?: () => void;
}

const WIN_TIER_LABELS: Record<WinTier, string> = {
  NONE: 'Sem Prêmio (NONE)',
  LDW: 'LDW (LOW_WIN)',
  NORMAL: 'Normal',
  BIG_WIN: 'Big Win',
  MEGA_WIN: 'Mega Win',
  FULL_SCREEN: 'Tela Cheia 10x',
};

const SYMBOL_SHORT: Record<string, string> = {
  ORANGE: 'LRJ',
  FIRECRACKER: 'FOG',
  ENVELOPE: 'ENV',
  POUCH: 'SAC',
  RUYI: 'RUY',
  INGOT: 'OUR',
  WILD: 'WLD',
  MYSTERY_CARD: 'CRT',
  BLANK: '---',
};

type AuthGatePhase = 'checking' | 'locked' | 'setup_required' | 'unlocked';

export const AnalyticsAuditModal: React.FC<AnalyticsAuditModalProps> = ({
  isOpen,
  onClose,
  auditToken,
  onAuditTokenChange,
  telemetry,
  dynamicRtpState,
  rolloverWageredCents,
  rolloverTargetCents,
  withdrawableBalanceCents,
  lockedBalanceCents,
  onResetTelemetry,
}) => {
  const activeRtpState = dynamicRtpState ?? resolveDynamicRtpState({});
  const [authPhase, setAuthPhase] = useState<AuthGatePhase>('checking');
  const [accessKeyInput, setAccessKeyInput] = useState<string>('');
  const [confirmKeyInput, setConfirmKeyInput] = useState<string>('');
  const [generatedKeyPreview, setGeneratedKeyPreview] = useState<string | null>(null);
  const [copiedGeneratedKey, setCopiedGeneratedKey] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'kpis' | 'audit'>('kpis');
  const [tierFilter, setTierFilter] = useState<'ALL' | WinTier>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setAccessKeyInput('');
      setConfirmKeyInput('');
      setGeneratedKeyPreview(null);
      setCopiedGeneratedKey(false);
      setAuthError(null);
      return;
    }

    let cancelled = false;

    const checkAccess = async () => {
      setAuthPhase('checking');
      setAuthError(null);

      if (auditToken) {
        try {
          const sessionRes = await fetch('/api/audit/session', {
            method: 'GET',
            headers: { Authorization: `Bearer ${auditToken}` },
            cache: 'no-store',
          });
          if (!cancelled && sessionRes.ok) {
            setAuthPhase('unlocked');
            return;
          }
          if (!cancelled) {
            onAuditTokenChange(null);
          }
        } catch {
          if (!cancelled) {
            onAuditTokenChange(null);
          }
        }
      }

      try {
        const statusRes = await fetch('/api/audit/status', {
          method: 'GET',
          cache: 'no-store',
        });
        const statusData = (await statusRes.json()) as {
          ok?: boolean;
          configured?: boolean;
          mode?: string;
        };
        if (cancelled) return;
        if (statusData.configured) {
          setAuthPhase('locked');
        } else {
          setAuthPhase('setup_required');
        }
      } catch {
        if (!cancelled) {
          setAuthPhase('locked');
          setAuthError('Não foi possível verificar o estado da chave de acesso.');
        }
      }
    };

    void checkAccess();

    return () => {
      cancelled = true;
    };
  }, [isOpen, auditToken, onAuditTokenChange]);

  const kpis = useMemo(() => getTelemetryKpis(telemetry), [telemetry]);

  const filteredAuditLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return telemetry.auditLogs.filter((entry) => {
      if (tierFilter !== 'ALL' && entry.win_tier !== tierFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.round_id.toLowerCase().includes(q) ||
        entry.seed_hash.toLowerCase().includes(q) ||
        entry.tier_label.toLowerCase().includes(q)
      );
    });
  }, [telemetry.auditLogs, tierFilter, searchQuery]);

  if (!isOpen) return null;

  const handleVerifyKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const key = accessKeyInput.trim();
    if (!key) {
      setAuthError('Informe a chave de acesso.');
      return;
    }

    setSubmittingAuth(true);
    try {
      const res = await fetch('/api/audit/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: key }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
        errorCode?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        if (data.errorCode === 'SETUP_REQUIRED') {
          setAuthPhase('setup_required');
        }
        setAuthError(data.error || 'Chave de acesso inválida.');
        return;
      }
      sound.playClick();
      setAccessKeyInput('');
      onAuditTokenChange(data.token);
      setAuthPhase('unlocked');
    } catch {
      setAuthError('Falha ao validar chave de acesso no servidor.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleGenerateRandomKey = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_';
    const bytes = new Uint8Array(20);
    window.crypto.getRandomValues(bytes);
    const randomKey = 'vt_' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    setAccessKeyInput(randomKey);
    setConfirmKeyInput(randomKey);
    setGeneratedKeyPreview(randomKey);
    setCopiedGeneratedKey(false);
    setAuthError(null);
  };

  const handleCopyGeneratedKey = async () => {
    if (!generatedKeyPreview) return;
    try {
      await navigator.clipboard.writeText(generatedKeyPreview);
      setCopiedGeneratedKey(true);
      setTimeout(() => setCopiedGeneratedKey(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSetupFirstKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const key = accessKeyInput.trim();
    if (key.length < 6) {
      setAuthError('A chave de acesso deve ter pelo menos 6 caracteres.');
      return;
    }
    if (key !== confirmKeyInput.trim()) {
      setAuthError('As chaves digitadas não coincidem.');
      return;
    }

    setSubmittingAuth(true);
    try {
      const res = await fetch('/api/audit/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: key }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
        errorCode?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        if (data.errorCode === 'ALREADY_CONFIGURED') {
          setAuthPhase('locked');
        }
        setAuthError(data.error || 'Não foi possível registrar a chave inicial.');
        return;
      }
      sound.playClick();
      setAccessKeyInput('');
      setConfirmKeyInput('');
      setGeneratedKeyPreview(null);
      onAuditTokenChange(data.token);
      setAuthPhase('unlocked');
    } catch {
      setAuthError('Erro de conexão ao definir chave inicial.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLockSession = () => {
    sound.playClick();
    onAuditTokenChange(null);
    setAuthPhase('locked');
    setAccessKeyInput('');
    setAuthError(null);
  };

  // Gate view: NO KPI or audit data is rendered in DOM until server validates the key
  if (authPhase !== 'unlocked' || !auditToken) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-gate-title"
      >
        <div className="relative w-full max-w-sm rounded-2xl bg-[#0e1017] border border-white/12 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#141720] border border-white/10 text-secondary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">vpn_key</span>
              </div>
              <div className="flex flex-col">
                <h2 id="audit-gate-title" className="font-sora text-[15px] font-bold text-on-surface">
                  {authPhase === 'setup_required' ? 'Definir Chave de Acesso' : 'Acesso Restrito'}
                </h2>
                <span className="font-space text-[11px] text-outline">
                  Auditoria e métricas operacionais
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onClose();
              }}
              aria-label="Fechar verificação de acesso"
              className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>

          {authPhase === 'checking' ? (
            <div className="py-6 text-center font-space text-[12px] text-on-surface-variant">
              Verificando credencial no servidor...
            </div>
          ) : authPhase === 'setup_required' ? (
            <form onSubmit={handleSetupFirstKey} className="flex flex-col gap-3">
              <p className="font-space text-[12px] text-on-surface-variant leading-relaxed">
                Defina sua chave exclusiva para monitoramento e testes (ou gere uma chave exclusiva agora). Em produção, configure também <code className="text-secondary">AUDIT_ACCESS_KEY</code> nas variáveis do servidor.
              </p>

              <button
                type="button"
                onClick={handleGenerateRandomKey}
                className="w-full h-10 rounded-lg bg-[#141720] hover:bg-white/10 border border-white/12 text-secondary font-space text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                <span>Gerar Chave Aleatória Exclusiva</span>
              </button>

              {generatedKeyPreview && (
                <div className="p-2.5 rounded-lg bg-[#141720] border border-secondary-container/40 flex items-center justify-between gap-2">
                  <code className="font-mono text-[11px] text-secondary break-all">
                    {generatedKeyPreview}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyGeneratedKey()}
                    className="h-7 px-2.5 rounded bg-white/10 hover:bg-white/15 font-space text-[11px] font-semibold text-on-surface shrink-0 cursor-pointer"
                  >
                    {copiedGeneratedKey ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              )}

              <input
                type="password"
                autoFocus
                autoComplete="new-password"
                value={accessKeyInput}
                onChange={(e) => {
                  setAccessKeyInput(e.target.value);
                  setGeneratedKeyPreview(null);
                }}
                placeholder="Sua chave (mín. 6 caracteres)"
                className="w-full h-11 px-3 rounded-lg bg-[#141720] border border-white/12 text-on-surface font-space text-[13px] focus:border-secondary-container focus:outline-none"
              />

              <input
                type="password"
                autoComplete="new-password"
                value={confirmKeyInput}
                onChange={(e) => setConfirmKeyInput(e.target.value)}
                placeholder="Confirme a chave de acesso"
                className="w-full h-11 px-3 rounded-lg bg-[#141720] border border-white/12 text-on-surface font-space text-[13px] focus:border-secondary-container focus:outline-none"
              />

              {authError && (
                <div className="px-3 py-2 rounded-lg bg-error-container/30 border border-error/40 text-error font-space text-[11px]">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full h-11 rounded-lg bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[13px] font-bold cursor-pointer disabled:opacity-60"
              >
                {submittingAuth ? 'Configurando...' : 'Ativar Chave e Acessar'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyKey} className="flex flex-col gap-3">
              <input
                type="password"
                autoFocus
                autoComplete="current-password"
                value={accessKeyInput}
                onChange={(e) => setAccessKeyInput(e.target.value)}
                placeholder="Chave de acesso"
                className="w-full h-11 px-3 rounded-lg bg-[#141720] border border-white/12 text-on-surface font-space text-[13px] focus:border-secondary-container focus:outline-none"
              />

              {authError && (
                <div className="px-3 py-2 rounded-lg bg-error-container/30 border border-error/40 text-error font-space text-[11px]">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full h-11 rounded-lg bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[13px] font-bold cursor-pointer disabled:opacity-60"
              >
                {submittingAuth ? 'Validando...' : 'Desbloquear Painel'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const handleCopyRoundId = async (roundId: string) => {
    try {
      await navigator.clipboard.writeText(roundId);
      setCopiedId(roundId);
      setTimeout(() => setCopiedId((prev) => (prev === roundId ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const rolloverPct =
    rolloverTargetCents > 0
      ? Math.min(100, Math.round((rolloverWageredCents / rolloverTargetCents) * 100))
      : 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analytics-audit-title"
    >
      <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#0e1017] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#141720] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-secondary-container/15 border border-secondary-container/35 text-secondary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">monitoring</span>
            </div>
            <div className="flex flex-col min-w-0">
              <h2
                id="analytics-audit-title"
                className="font-sora text-[16px] sm:text-[18px] font-bold text-on-surface truncate"
              >
                Métricas Pós-Deploy &amp; Auditoria de Giros
              </h2>
              <p className="font-space text-[12px] text-on-surface-variant truncate tabular-nums">
                Alta Variância σ≈{HIGH_VARIANCE_TARGET_SIGMA.toFixed(1).replace('.', ',')}w · RTP Dinâmico 96%→40% (Ativo: {activeRtpState.targetRtpPct.toFixed(1).replace('.', ',')}%) · Cap {HIGH_VARIANCE_DRY_SPELL_CAP} giros
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleLockSession}
              className="h-9 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-on-surface-variant hover:text-on-surface font-space text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]">lock</span>
              <span>Bloquear</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onClose();
              }}
              aria-label="Fechar painel de métricas"
              className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center justify-between gap-3 px-5 py-2.5 border-b border-white/10 bg-[#11141c] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setActiveTab('kpis');
              }}
              className={`h-9 px-3.5 rounded-lg font-space text-[12px] font-bold transition-colors cursor-pointer ${
                activeTab === 'kpis'
                  ? 'bg-primary-container text-on-primary'
                  : 'bg-white/5 text-on-surface-variant hover:text-on-surface border border-white/10'
              }`}
            >
              KPIs &amp; Retenção
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setActiveTab('audit');
              }}
              className={`h-9 px-3.5 rounded-lg font-space text-[12px] font-bold transition-colors cursor-pointer tabular-nums ${
                activeTab === 'audit'
                  ? 'bg-primary-container text-on-primary'
                  : 'bg-white/5 text-on-surface-variant hover:text-on-surface border border-white/10'
              }`}
            >
              Auditoria Imutável ({telemetry.auditLogs.length})
            </button>
          </div>

          {onResetTelemetry && telemetry.totalSpins > 0 && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onResetTelemetry();
              }}
              className="h-8 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 font-space text-[11px] font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              Limpar Amostra Local
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
          {activeTab === 'kpis' ? (
            <>
              {/* Top 4 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-1">
                  <span className="font-space text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    GGR (Apostas - Prêmios)
                  </span>
                  <span
                    className={`font-sora text-[22px] font-extrabold tabular-nums ${
                      kpis.ggrCents >= 0 ? 'text-secondary' : 'text-error'
                    }`}
                  >
                    {formatBRL(kpis.ggrCents)}
                  </span>
                  <span className="font-space text-[11px] text-outline tabular-nums">
                    {formatBRL(kpis.totalWageredCents)} apostado · RTP real {kpis.observedRtpPct.toFixed(1)}%
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-1">
                  <span className="font-space text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Duração Média da Sessão
                  </span>
                  <span className="font-sora text-[22px] font-extrabold text-on-surface tabular-nums">
                    {kpis.avgSessionMinutes.toFixed(1)} min
                  </span>
                  <span className="font-space text-[11px] text-outline tabular-nums">
                    {kpis.avgSpinsPerSession.toFixed(1)} giros/sessão · {kpis.totalSessionsCount} sessões
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-1">
                  <span className="font-space text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Conclusão de Rollover
                  </span>
                  <span className="font-sora text-[22px] font-extrabold text-secondary tabular-nums">
                    {kpis.rolloverCompletionRatePct.toFixed(1)}%
                  </span>
                  <span className="font-space text-[11px] text-outline tabular-nums">
                    {kpis.rolloverCompletedCount} concluídos de {kpis.rolloverInitiatedCount} iniciados
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-1">
                  <span className="font-space text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Churn após Dry Spell
                  </span>
                  <span className="font-sora text-[22px] font-extrabold text-on-surface tabular-nums">
                    {kpis.churnAfterDrySpellPct.toFixed(1)}%
                  </span>
                  <span className="font-space text-[11px] text-outline tabular-nums">
                    {kpis.drySpellChurnCount} saídas com ≥4 perdas seguidas
                  </span>
                </div>
              </div>

              {/* Session & Liquidity Lock Real-Time Snapshot */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-sora text-[13px] font-bold text-on-surface">
                      Telemetria da Sessão Ativa
                    </span>
                    <span className="font-space text-[11px] text-outline tabular-nums">
                      {kpis.totalSpins} giros totais
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[12px] font-space">
                    <div className="flex flex-col gap-0.5 p-2.5 rounded-lg bg-[#0e1017] border border-white/8">
                      <span className="text-[11px] text-outline">Perdas Consecutivas</span>
                      <span className="text-[15px] font-bold text-on-surface tabular-nums">
                        {kpis.consecutiveLosses} / {HIGH_VARIANCE_DRY_SPELL_CAP} (Cap)
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 p-2.5 rounded-lg bg-[#0e1017] border border-white/8">
                      <span className="text-[11px] text-outline">RTP Ativo (Estágio {activeRtpState.effectiveStep.toFixed(1)}/7)</span>
                      <span className="text-[15px] font-bold text-secondary tabular-nums">
                        {activeRtpState.targetRtpPct.toFixed(1)}% · D{activeRtpState.dayComponent} / {activeRtpState.depositCount} dep.
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 p-2.5 rounded-lg bg-[#0e1017] border border-white/8">
                      <span className="text-[11px] text-outline">Volatilidade σ/w · Picos 15x–50x</span>
                      <span className="text-[15px] font-bold text-on-surface tabular-nums">
                        {kpis.observedSigmaPerBet.toFixed(2)}w · {kpis.burst15x50xCount} ({kpis.burst15x50xPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 p-2.5 rounded-lg bg-[#0e1017] border border-white/8">
                      <span className="text-[11px] text-outline">Resultado Líquido · Vel.</span>
                      <span
                        className={`text-[15px] font-bold tabular-nums ${
                          kpis.sessionNetCents >= 0 ? 'text-secondary' : 'text-primary'
                        }`}
                      >
                        {formatBRL(kpis.sessionNetCents)} · {kpis.currentSpinVelocity.toFixed(1)}/m
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-sora text-[13px] font-bold text-on-surface">
                      Trava de Liquidez &amp; Rollover
                    </span>
                    <span className="font-space text-[11px] text-secondary font-bold tabular-nums">
                      {rolloverPct}% concluído
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[12px] font-space">
                    <div className="flex flex-col gap-0.5 p-2.5 rounded-lg bg-[#0e1017] border border-white/8">
                      <span className="text-[11px] text-outline">Saldo Real (Sacável)</span>
                      <span className="text-[15px] font-bold text-on-surface tabular-nums">
                        {formatBRL(withdrawableBalanceCents)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 p-2.5 rounded-lg bg-[#0e1017] border border-white/8">
                      <span className="text-[11px] text-outline">Saldo Bônus (Bloqueado)</span>
                      <span className="text-[15px] font-bold text-secondary tabular-nums">
                        {formatBRL(lockedBalanceCents)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between font-space text-[11px] text-on-surface-variant tabular-nums">
                      <span>Progresso (100% Fortune Tiger e Aviator · 0% outros jogos)</span>
                      <span>
                        {formatBRL(rolloverWageredCents)} / {formatBRL(rolloverTargetCents)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#0e1017] overflow-hidden border border-white/5">
                      <div
                        className="h-full bg-gradient-to-r from-primary-container to-secondary-container transition-all duration-300"
                        style={{ width: `${rolloverPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Distribution + 10M Monte Carlo Calibration */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="font-sora text-[13px] font-bold text-on-surface">
                      Distribuição de Eventos (LDW vs. Vitórias)
                    </span>
                    <span className="font-space text-[11px] text-outline tabular-nums">
                      Hit Rate {kpis.hitFrequencyPct.toFixed(1)}% · LDW {kpis.ldwShareOfHitsPct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="flex flex-col gap-2">
                    {(['LDW', 'NORMAL', 'BIG_WIN', 'MEGA_WIN', 'FULL_SCREEN', 'NONE'] as WinTier[]).map(
                      (tier) => {
                        const count = telemetry.winTierCounts[tier] || 0;
                        const pct =
                          telemetry.totalSpins > 0
                            ? Math.round((count / telemetry.totalSpins) * 1000) / 10
                            : 0;
                        return (
                          <div key={tier} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between font-space text-[11px] tabular-nums">
                              <span className="text-on-surface-variant">{WIN_TIER_LABELS[tier]}</span>
                              <span className="text-on-surface font-semibold">
                                {count} ({pct.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#0e1017] overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  tier === 'LDW'
                                    ? 'bg-secondary-container'
                                    : tier === 'NONE'
                                      ? 'bg-white/20'
                                      : 'bg-primary-container'
                                }`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#141720] border border-white/10 flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="font-sora text-[13px] font-bold text-on-surface">
                      Calibração Monte Carlo (5.000.000 de Giros / Estágio)
                    </span>
                    <p className="font-space text-[12px] text-on-surface-variant leading-relaxed">
                      Decaimento linear auditado via <code className="text-secondary">npm run simulate:rtp</code>{' '}
                      (Dia 1: 96% → Dia 3: 75% → Dia 5: 55% → Dia 7: 40%).
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-[12px] font-space tabular-nums">
                    <div className="p-2.5 rounded-lg bg-[#0e1017] border border-white/8 flex flex-col">
                      <span className="text-[11px] text-outline">Curva Dinâmica (D1→D7)</span>
                      <span className="font-bold text-secondary">
                        {MONTE_CARLO_BENCHMARK.actualRtpPct.toFixed(1)}% → {MONTE_CARLO_BENCHMARK.day3RtpPct.toFixed(1)}% → {MONTE_CARLO_BENCHMARK.day5RtpPct.toFixed(1)}% → {MONTE_CARLO_BENCHMARK.day7RtpPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0e1017] border border-white/8 flex flex-col">
                      <span className="text-[11px] text-outline">Desvio Padrão / Picos</span>
                      <span className="font-bold text-on-surface">
                        σ = {MONTE_CARLO_BENCHMARK.sigmaPerBet}w · {MONTE_CARLO_BENCHMARK.burst15x50xPct}% (15x–50x)
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0e1017] border border-white/8 flex flex-col">
                      <span className="text-[11px] text-outline">Hit Freq. / LDW Share</span>
                      <span className="font-bold text-on-surface">
                        {MONTE_CARLO_BENCHMARK.hitFrequencyPct}% · {MONTE_CARLO_BENCHMARK.ldwShareOfHitsPct}% LDW
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0e1017] border border-white/8 flex flex-col">
                      <span className="text-[11px] text-outline">Dry Spell Máximo</span>
                      <span className="font-bold text-on-surface">
                        {MONTE_CARLO_BENCHMARK.maxConsecutiveLosses} giros sem prêmio
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Immutable Round Audit Log Tab */
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por round_id, seed_hash ou tier..."
                    className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#141720] border border-white/12 text-on-surface font-space text-[12px] focus:border-secondary-container focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(['ALL', 'LDW', 'NORMAL', 'BIG_WIN', 'MEGA_WIN', 'FULL_SCREEN', 'NONE'] as const).map(
                    (tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => {
                          sound.playClick();
                          setTierFilter(tier);
                        }}
                        className={`h-9 px-3 rounded-lg font-space text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                          tierFilter === tier
                            ? 'bg-primary-container text-on-primary'
                            : 'bg-[#141720] border border-white/10 text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {tier === 'ALL' ? 'Todos' : tier}
                      </button>
                    )
                  )}
                </div>
              </div>

              {telemetry.auditLogs.length === 0 ? (
                <div className="p-8 rounded-xl bg-[#141720] border border-white/10 text-center flex flex-col items-center gap-2">
                  <span className="material-symbols-outlined text-[28px] text-outline">receipt_long</span>
                  <span className="font-sora text-[14px] font-bold text-on-surface">
                    Nenhum registro de rodada ainda
                  </span>
                  <span className="font-space text-[12px] text-on-surface-variant max-w-md">
                    Faça giros no Fortune Tiger para gravar logs imutáveis com round_id, seed_hash, matriz 3x3 e estado do rollover.
                  </span>
                </div>
              ) : filteredAuditLogs.length === 0 ? (
                <div className="p-8 rounded-xl bg-[#141720] border border-white/10 text-center flex flex-col items-center gap-3">
                  <span className="font-space text-[12px] text-on-surface-variant">
                    Nenhuma rodada corresponde aos filtros selecionados.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTierFilter('ALL');
                      setSearchQuery('');
                    }}
                    className="h-9 px-4 rounded-lg bg-white/10 hover:bg-white/15 font-space text-[12px] font-bold text-on-surface cursor-pointer"
                  >
                    Limpar Filtros
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {filteredAuditLogs.map((entry) => {
                    const rowStrings = [0, 1, 2].map((r) =>
                      [0, 1, 2]
                        .map((c) => SYMBOL_SHORT[entry.matrix?.[c]?.[r] || 'BLANK'] || '---')
                        .join(' ')
                    );

                    return (
                      <div
                        key={entry.round_id}
                        className="p-3.5 rounded-xl bg-[#141720] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => void handleCopyRoundId(entry.round_id)}
                              title="Copiar round_id"
                              className="font-mono text-[12px] font-bold text-secondary hover:underline cursor-pointer"
                            >
                              {entry.round_id}
                              {copiedId === entry.round_id ? ' (copiado)' : ''}
                            </button>
                            <span className="font-space text-[11px] text-outline tabular-nums">
                              · {new Date(entry.timestamp).toLocaleTimeString('pt-BR')} ·{' '}
                              {entry.tier_label}
                              {entry.dry_spell_boost_applied ? ' · Dry Spell Boost' : ''}
                              {entry.mystery_triggered
                                ? ` · Carta Misteriosa ${entry.mystery_multiplier}x`
                                : ''}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 flex-wrap font-mono text-[11px] text-on-surface-variant tabular-nums">
                            <span title={entry.seed_hash}>
                              seed: {entry.seed_hash.slice(0, 14)}…
                            </span>
                            <span>grade: [{rowStrings.join(' | ')}]</span>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 tabular-nums">
                          <span className="font-sora text-[13px] font-bold text-on-surface">
                            Aposta {formatBRL(entry.bet_cents)} → Prêmio {formatBRL(entry.total_win_cents)}
                          </span>
                          <span
                            className={`font-space text-[11px] font-semibold ${
                              entry.net_cents >= 0 ? 'text-secondary' : 'text-on-surface-variant'
                            }`}
                          >
                            Líquido: {entry.net_cents >= 0 ? '+' : ''}
                            {formatBRL(entry.net_cents)} · Rollover:{' '}
                            {formatBRL(entry.rollover_current_cents)} /{' '}
                            {formatBRL(entry.rollover_target_cents)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
