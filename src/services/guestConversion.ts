import { useEffect, useState } from 'react';

export const SPECIAL_OFFER_DURATION_MS = 15 * 60 * 1000;
const OFFER_EXPIRY_STORAGE_KEY = 'vortex_special_offer_expires_at_v1';

export interface SocialProofEntry {
  name: string;
  amount: string;
  game: 'Fortune Tiger' | 'Aviator';
  ago: string;
}

export const GUEST_SOCIAL_PROOF: SocialProofEntry[] = [
  { name: 'Camila V.', amount: 'R$ 180,00', game: 'Fortune Tiger', ago: 'há 1 min' },
  { name: 'Lucas M.', amount: 'R$ 245,00', game: 'Aviator', ago: 'há 2 min' },
  { name: 'Rafael S.', amount: 'R$ 320,50', game: 'Fortune Tiger', ago: 'há 3 min' },
  { name: 'Beatriz L.', amount: 'R$ 150,00', game: 'Aviator', ago: 'há 4 min' },
];

export function getOrInitSpecialOfferExpiresAt(nowMs: number = Date.now()): number {
  try {
    const storage =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as { localStorage?: Storage }).localStorage;
    if (storage) {
      const raw = storage.getItem(OFFER_EXPIRY_STORAGE_KEY);
      const parsed = raw ? Number(raw) : NaN;
      if (Number.isFinite(parsed) && parsed > nowMs) {
        return parsed;
      }
      const nextExpiry = nowMs + SPECIAL_OFFER_DURATION_MS;
      storage.setItem(OFFER_EXPIRY_STORAGE_KEY, String(nextExpiry));
      return nextExpiry;
    }
  } catch {
    // Ignore localStorage access failures
  }
  return nowMs + SPECIAL_OFFER_DURATION_MS;
}

export function formatCountdownMMSS(expiresAtMs: number, nowMs: number = Date.now()): string {
  const remainingSec = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
  const minutes = Math.floor(remainingSec / 60);
  const seconds = remainingSec % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function useOfferCountdown(expiresAtMs: number): {
  formattedTime: string;
  isExpired: boolean;
} {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [expiresAtMs]);

  return {
    formattedTime: formatCountdownMMSS(expiresAtMs, nowMs),
    isExpired: nowMs >= expiresAtMs,
  };
}

export function useRotatingSocialProof(intervalMs: number = 3800): SocialProofEntry {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % GUEST_SOCIAL_PROOF.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return GUEST_SOCIAL_PROOF[idx];
}
