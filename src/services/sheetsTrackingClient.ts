import { PlayerState, UserAccount } from '../types/casino';
import { formatCPFInput } from './authStorage';

export interface TrackingIdentity {
  userId: string;
  name: string;
  email: string;
  cpf: string;
  phone: string;
  pixKey: string;
}

export type SheetTrackingPayload =
  | ({
      type: 'register';
      timestamp?: number;
      bonusCents: number;
      utm: string;
    } & TrackingIdentity)
  | ({
      type: 'bet';
      timestamp?: number;
      game: string;
      betCents: number;
      winCents: number;
      multiplier?: string;
      totalBetsCount: number;
      totalWageredCents: number;
      realBalanceCents: number;
      bonusBalanceCents: number;
    } & TrackingIdentity)
  | ({
      type: 'deposit';
      timestamp?: number;
      amountCents: number;
      status: 'pending' | 'paid' | 'failed';
      txId?: string;
      depositCount: number;
    } & TrackingIdentity)
  | ({
      type: 'withdraw';
      timestamp?: number;
      amountCents: number;
      status: 'pending' | 'completed';
    } & TrackingIdentity);

export function buildTrackingIdentity(
  account: UserAccount | null,
  player: PlayerState
): TrackingIdentity {
  const rawCpf = account?.cpfDigits || '';
  const cpf = rawCpf.length === 11 ? formatCPFInput(rawCpf) : player.cpfMasked || '';
  return {
    userId: account?.id || 'guest',
    name: account?.name || player.name || 'Visitante',
    email: account?.email || player.email || '',
    cpf,
    phone: account?.phoneDigits || player.phoneDigits || '',
    pixKey: player.pixKey || account?.pixKey || cpf,
  };
}

export function getUtmSummary(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'ref'];
    const parts: string[] = [];
    for (const k of keys) {
      const v = params.get(k)?.trim();
      if (v) parts.push(`${k}=${v}`);
    }
    return parts.join(' | ').slice(0, 240);
  } catch {
    return '';
  }
}

export function trackSheetEvent(payload: SheetTrackingPayload): void {
  if (typeof fetch !== 'function') return;
  try {
    void fetch('/api/tracking/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        timestamp: payload.timestamp || Date.now(),
      }),
      keepalive: true,
    }).catch(() => {
      // Non-blocking background tracking; never disrupt gameplay
    });
  } catch {
    // ignore
  }
}
