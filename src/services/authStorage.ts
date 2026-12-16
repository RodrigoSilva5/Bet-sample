import { LedgerTransaction, PlayerState, UserAccount } from '../types/casino';
import {
  BONUS_WAGERING_MULTIPLIER,
  createInitialWarmupStreak,
  GUEST_ENTRY_BONUS_CENTS,
  normalizeStreakForToday,
  REGISTRATION_BONUS_CENTS,
} from './warmupService';

const ACCOUNTS_KEY = 'vortex_accounts_v1';
const SESSION_KEY = 'vortex_session_v1';
const GUEST_TRIAL_KEY = 'vortex_guest_trial_v1';
const SPECIAL_LINK_WELCOME_SEEN_KEY = 'vortex_special_link_welcome_v1';

export function hasSeenSpecialLinkWelcome(): boolean {
  try {
    return localStorage.getItem(SPECIAL_LINK_WELCOME_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSpecialLinkWelcomeSeen(): void {
  try {
    localStorage.setItem(SPECIAL_LINK_WELCOME_SEEN_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export const CYBER_AVATARS: { id: string; label: string; url: string }[] = [
  {
    id: 'crown-red',
    label: 'Coroa Rubi',
    url: `data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#e11d48"/><stop offset="100%" stop-color="#fbbf24"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="#121418"/><circle cx="50" cy="50" r="44" fill="none" stroke="url(#g1)" stroke-width="5"/><path d="M25 64 L31 34 L50 49 L69 34 L75 64 Z" fill="#fbbf24" stroke="#e11d48" stroke-width="3" stroke-linejoin="round"/></svg>'
    )}`,
  },
  {
    id: 'tiger-gold',
    label: 'Tigre Dourado',
    url: `data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g2" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#be123c"/></linearGradient></defs><rect width="100" height="100" rx="50" fill="#181a20"/><circle cx="50" cy="50" r="44" fill="none" stroke="url(#g2)" stroke-width="5"/><polygon points="50,22 76,68 24,68" fill="none" stroke="#fbbf24" stroke-width="5" stroke-linejoin="round"/><circle cx="42" cy="52" r="4" fill="#e11d48"/><circle cx="58" cy="52" r="4" fill="#e11d48"/></svg>'
    )}`,
  },
  {
    id: 'aviator-ace',
    label: 'Piloto Ás',
    url: `data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#0e0f12"/><circle cx="50" cy="50" r="44" fill="none" stroke="#e11d48" stroke-width="5"/><circle cx="50" cy="48" r="24" fill="#1a1d24" stroke="#fbbf24" stroke-width="3"/><rect x="33" y="38" width="34" height="16" rx="8" fill="#fbbf24" opacity="0.9"/><circle cx="42" cy="46" r="2.5" fill="#0e0f12"/></svg>'
    )}`,
  },
  {
    id: 'diamond-vip',
    label: 'Diamante VIP',
    url: `data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#14161b"/><circle cx="50" cy="50" r="44" fill="none" stroke="#fbbf24" stroke-width="5"/><polygon points="50,22 76,44 50,78 24,44" fill="#e11d48" opacity="0.35" stroke="#fbbf24" stroke-width="4" stroke-linejoin="round"/></svg>'
    )}`,
  },
  {
    id: 'spade-club',
    label: 'Ás de Ouro',
    url: `data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#121418"/><circle cx="50" cy="50" r="44" fill="none" stroke="#e11d48" stroke-width="5"/><path d="M50 22 C30 42 26 56 38 64 C44 68 48 64 50 60 C52 64 56 68 62 64 C74 56 70 42 50 22 Z" fill="#e11d48" stroke="#fbbf24" stroke-width="3"/></svg>'
    )}`,
  },
  {
    id: 'bolt-turbo',
    label: 'Turbo Bet',
    url: `data:image/svg+xml;utf8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#0e0f12"/><circle cx="50" cy="50" r="44" fill="none" stroke="#fbbf24" stroke-width="5"/><polygon points="54,20 30,54 48,54 44,80 70,46 52,46" fill="#e11d48"/></svg>'
    )}`,
  },
];

export const GUEST_PLAYER_STATE: PlayerState = {
  name: 'Visitante',
  avatarUrl: CYBER_AVATARS[0].url,
  cpfMasked: '***.***.***-**',
  pixKey: '',
  realBalanceCents: 0,
  bonusBalanceCents: GUEST_ENTRY_BONUS_CENTS, // R$ 50,00 automático via Link Especial
  soundEnabled: true,
  kycApproved: false,
  rolloverWageredCents: 0,
  rolloverTargetCents: GUEST_ENTRY_BONUS_CENTS * BONUS_WAGERING_MULTIPLIER, // 3x sobre o bônus inicial
  firstDepositClaimed: false,
  depositCount: 0,
  createdAt: Date.now(),
  withdrawAttempted: false,
  isGuestDemo: true,
  warmupStreak: createInitialWarmupStreak(),
};

function createGuestWelcomeTransaction(amountCents: number): LedgerTransaction {
  return {
    id: `bon_guest_${Date.now().toString(36)}`,
    timestamp: Date.now(),
    type: 'bonus',
    game: 'Link Especial · Boas-Vindas',
    amountCents,
    balanceAfterCents: amountCents,
    status: 'completed',
  };
}

export function getGuestTrialState(): {
  player: PlayerState;
  transactions: LedgerTransaction[];
} {
  try {
    const raw = localStorage.getItem(GUEST_TRIAL_KEY);
    if (!raw) {
      return {
        player: {
          ...GUEST_PLAYER_STATE,
          createdAt: Date.now(),
          warmupStreak: createInitialWarmupStreak(),
        },
        transactions: [createGuestWelcomeTransaction(GUEST_ENTRY_BONUS_CENTS)],
      };
    }
    const parsed = JSON.parse(raw);
    const parsedPlayer = parsed.player || {};
    const parsedTarget = Number(parsedPlayer.rolloverTargetCents);
    const parsedWagered = Number(parsedPlayer.rolloverWageredCents || 0);
    const parsedBonus = Number(parsedPlayer.bonusBalanceCents ?? GUEST_ENTRY_BONUS_CENTS);
    // Migrate untouched legacy 5x guest target (25000) to new 3x rule (15000)
    const normalizedTarget =
      parsedWagered === 0 && parsedBonus === GUEST_ENTRY_BONUS_CENTS && parsedTarget === 25000
        ? GUEST_ENTRY_BONUS_CENTS * BONUS_WAGERING_MULTIPLIER
        : Number.isFinite(parsedTarget)
          ? parsedTarget
          : GUEST_ENTRY_BONUS_CENTS * BONUS_WAGERING_MULTIPLIER;

    return {
      player: {
        ...GUEST_PLAYER_STATE,
        ...parsedPlayer,
        rolloverTargetCents: normalizedTarget,
        isGuestDemo: true,
        depositCount: Number.isFinite(Number(parsedPlayer.depositCount))
          ? Number(parsedPlayer.depositCount)
          : parsedPlayer.firstDepositClaimed
            ? 1
            : 0,
        createdAt: Number.isFinite(Number(parsedPlayer.createdAt))
          ? Number(parsedPlayer.createdAt)
          : Date.now(),
        withdrawAttempted: Boolean(parsedPlayer.withdrawAttempted),
        warmupStreak: normalizeStreakForToday(parsedPlayer.warmupStreak),
      },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    };
  } catch {
    return {
      player: {
        ...GUEST_PLAYER_STATE,
        createdAt: Date.now(),
        warmupStreak: createInitialWarmupStreak(),
      },
      transactions: [createGuestWelcomeTransaction(GUEST_ENTRY_BONUS_CENTS)],
    };
  }
}

export function saveGuestTrialState(
  player: PlayerState,
  transactions: LedgerTransaction[]
): void {
  try {
    localStorage.setItem(GUEST_TRIAL_KEY, JSON.stringify({ player, transactions }));
  } catch {
    // ignore storage quota errors
  }
}

export function clearGuestTrialState(): void {
  try {
    localStorage.removeItem(GUEST_TRIAL_KEY);
  } catch {
    // ignore
  }
}

export function formatCPFInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function maskCPF(cpfDigits: string): string {
  const digits = cpfDigits.replace(/\D/g, '');
  if (digits.length !== 11) return '***.***.***-**';
  return `${digits.slice(0, 3)}.***.***-${digits.slice(9, 11)}`;
}

export function normalizePhoneDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits.slice(2);
  }
  return digits.slice(0, 11);
}

export function formatPhoneInput(value: string): string {
  const digits = normalizePhoneDigits(value);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

export function isValidPhone(phoneInput: string): boolean {
  const digits = normalizePhoneDigits(phoneInput);
  if (digits.length !== 10 && digits.length !== 11) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  return Number(digits.slice(0, 2)) >= 11;
}

export function isValidCPF(cpfInput: string): boolean {
  const cpf = cpfInput.replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  return rev === parseInt(cpf.charAt(10), 10);
}

function encodePassword(password: string): string {
  let hash = 5381;
  const salted = `vortex_salt_${password}_2026`;
  for (let i = 0; i < salted.length; i++) {
    hash = (hash * 33) ^ salted.charCodeAt(i);
  }
  return `vx_${(hash >>> 0).toString(16)}`;
}

function readAccounts(): UserAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: UserAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota errors
  }
}

export function getCurrentSessionUserId(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.userId === 'string' ? parsed.userId : null;
  } catch {
    return null;
  }
}

function setCurrentSession(userId: string | null): void {
  try {
    if (!userId) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, loggedInAt: Date.now() }));
    }
  } catch {
    // ignore
  }
}

export function getCurrentAccount(): UserAccount | null {
  const userId = getCurrentSessionUserId();
  if (!userId) return null;
  const accounts = readAccounts();
  const match = accounts.find((acc) => acc.id === userId) || null;
  if (!match) return null;
  return {
    ...match,
    playerState: {
      withdrawAttempted: false,
      ...match.playerState,
      depositCount: Number.isFinite(Number(match.playerState.depositCount))
        ? Number(match.playerState.depositCount)
        : match.playerState.firstDepositClaimed
          ? 1
          : 0,
      createdAt: Number.isFinite(Number(match.playerState.createdAt))
        ? Number(match.playerState.createdAt)
        : match.createdAt,
      warmupStreak: normalizeStreakForToday(match.playerState.warmupStreak),
    },
  };
}

export function registerAccount(params: {
  name: string;
  email: string;
  cpf: string;
  phone?: string;
  password: string;
  guestSeed?: {
    playerState: PlayerState;
    transactions: LedgerTransaction[];
  };
}): { ok: true; account: UserAccount } | { ok: false; error: string } {
  const cleanName = params.name.trim().replace(/\s+/g, ' ');
  const cleanEmail = params.email.trim().toLowerCase();
  const cpfDigits = params.cpf.replace(/\D/g, '');
  const phoneDigits = params.phone ? normalizePhoneDigits(params.phone) : '';

  if (cleanName.length < 3) {
    return { ok: false, error: 'Informe seu nome completo (mínimo 3 caracteres).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  if (!isValidCPF(cpfDigits)) {
    return { ok: false, error: 'CPF inválido. Verifique os 11 dígitos informados.' };
  }
  if (params.phone !== undefined && !isValidPhone(phoneDigits)) {
    return { ok: false, error: 'Informe um telefone/WhatsApp válido com DDD (10 ou 11 dígitos).' };
  }
  if (params.password.length < 6) {
    return { ok: false, error: 'A senha deve ter pelo menos 6 caracteres.' };
  }

  const accounts = readAccounts();
  if (accounts.some((acc) => acc.email === cleanEmail)) {
    return { ok: false, error: 'Este e-mail já está cadastrado. Faça login na sua conta.' };
  }
  if (accounts.some((acc) => acc.cpfDigits === cpfDigits)) {
    return { ok: false, error: 'Este CPF já possui uma conta cadastrada.' };
  }

  const maskedCpf = maskCPF(cpfDigits);
  const avatarUrl = CYBER_AVATARS[accounts.length % CYBER_AVATARS.length].url;
  const userId = `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  // Migrate any guest welcome bonus & 7-day trail progress, and credit +R$ 100,00 registration bonus
  const seededBonus = params.guestSeed
    ? params.guestSeed.playerState.bonusBalanceCents + params.guestSeed.playerState.realBalanceCents
    : GUEST_ENTRY_BONUS_CENTS;
  const seededWagered = params.guestSeed?.playerState.rolloverWageredCents || 0;
  const rawSeededTarget =
    params.guestSeed?.playerState.rolloverTargetCents ??
    seededBonus * BONUS_WAGERING_MULTIPLIER;
  const normalizedGuestTarget =
    seededWagered === 0 && seededBonus === GUEST_ENTRY_BONUS_CENTS && rawSeededTarget === 25000
      ? GUEST_ENTRY_BONUS_CENTS * BONUS_WAGERING_MULTIPLIER
      : rawSeededTarget;

  const registrationBonusCents = REGISTRATION_BONUS_CENTS;
  const totalBonusAfterReg = seededBonus + registrationBonusCents;
  const totalTargetAfterReg =
    normalizedGuestTarget + registrationBonusCents * BONUS_WAGERING_MULTIPLIER;

  const initialPlayerState: PlayerState = {
    name: cleanName,
    email: cleanEmail,
    avatarUrl,
    cpfMasked: maskedCpf,
    phoneDigits: phoneDigits || undefined,
    pixKey: formatCPFInput(cpfDigits),
    realBalanceCents: 0,
    bonusBalanceCents: totalBonusAfterReg,
    soundEnabled: params.guestSeed?.playerState.soundEnabled ?? true,
    kycApproved: true,
    rolloverWageredCents: seededWagered,
    rolloverTargetCents: totalTargetAfterReg,
    firstDepositClaimed: false,
    depositCount: 0,
    createdAt: params.guestSeed?.playerState.createdAt || Date.now(),
    withdrawAttempted: params.guestSeed?.playerState.withdrawAttempted ?? false,
    isGuestDemo: false,
    warmupStreak: normalizeStreakForToday(params.guestSeed?.playerState.warmupStreak),
  };

  const baseTransactions: LedgerTransaction[] =
    params.guestSeed && params.guestSeed.transactions.length > 0
      ? [...params.guestSeed.transactions]
      : [
          {
            id: `bon_${Date.now().toString(36)}`,
            timestamp: Date.now() - 1000,
            type: 'bonus',
            game: 'Link Especial · Boas-Vindas',
            amountCents: seededBonus,
            balanceAfterCents: seededBonus,
            status: 'completed',
          },
        ];

  const registrationBonusTx: LedgerTransaction = {
    id: `bon_reg_${Date.now().toString(36)}`,
    timestamp: Date.now(),
    type: 'bonus',
    game: 'Bônus de Cadastro',
    amountCents: registrationBonusCents,
    balanceAfterCents: totalBonusAfterReg,
    status: 'completed',
  };

  const initialTransactions: LedgerTransaction[] = [registrationBonusTx, ...baseTransactions];

  const newAccount: UserAccount = {
    id: userId,
    name: cleanName,
    email: cleanEmail,
    cpfDigits,
    cpfMasked: maskedCpf,
    phoneDigits: phoneDigits || undefined,
    pixKey: formatCPFInput(cpfDigits),
    passwordHash: encodePassword(params.password),
    avatarUrl,
    createdAt: Date.now(),
    playerState: initialPlayerState,
    transactions: initialTransactions,
  };

  writeAccounts([newAccount, ...accounts]);
  setCurrentSession(userId);
  clearGuestTrialState();
  return { ok: true, account: newAccount };
}

export function loginAccount(params: {
  identifier: string;
  password: string;
}): { ok: true; account: UserAccount } | { ok: false; error: string } {
  const cleanId = params.identifier.trim().toLowerCase();
  const digitsOnly = params.identifier.replace(/\D/g, '');
  if (!cleanId) {
    return { ok: false, error: 'Informe seu e-mail ou CPF.' };
  }
  if (!params.password) {
    return { ok: false, error: 'Informe sua senha.' };
  }

  const accounts = readAccounts();
  const match = accounts.find(
    (acc) => acc.email === cleanId || (digitsOnly.length === 11 && acc.cpfDigits === digitsOnly)
  );

  if (!match) {
    return { ok: false, error: 'Conta não encontrada. Verifique seus dados ou crie uma conta.' };
  }
  if (match.passwordHash === '__server_verified__') {
    return { ok: false, error: 'Validação no servidor obrigatória para esta conta.' };
  }
  if (match.passwordHash !== encodePassword(params.password)) {
    return { ok: false, error: 'Senha incorreta. Tente novamente.' };
  }

  setCurrentSession(match.id);
  return { ok: true, account: match };
}

export function upsertServerTestAccount(serverAccount: UserAccount): UserAccount {
  const accounts = readAccounts();
  const existing = accounts.find((acc) => acc.id === serverAccount.id);
  const resolvedAccount: UserAccount = existing
    ? {
        ...serverAccount,
        playerState: {
          ...serverAccount.playerState,
          ...existing.playerState,
          realBalanceCents: Math.max(
            existing.playerState.realBalanceCents,
            serverAccount.playerState.realBalanceCents
          ),
          bonusBalanceCents: existing.playerState.bonusBalanceCents,
          warmupStreak: normalizeStreakForToday(existing.playerState.warmupStreak),
        },
        transactions: existing.transactions.length > 0 ? existing.transactions : serverAccount.transactions,
      }
    : serverAccount;

  const filtered = accounts.filter((acc) => acc.id !== serverAccount.id);
  writeAccounts([resolvedAccount, ...filtered]);
  setCurrentSession(resolvedAccount.id);
  clearGuestTrialState();
  return resolvedAccount;
}

export function logoutAccount(): void {
  setCurrentSession(null);
}

export function updateAccountState(
  userId: string,
  updater: (acc: UserAccount) => UserAccount
): UserAccount | null {
  const accounts = readAccounts();
  const idx = accounts.findIndex((a) => a.id === userId);
  if (idx === -1) return null;
  const updated = updater(accounts[idx]);
  accounts[idx] = updated;
  writeAccounts(accounts);
  return updated;
}

export function updateAccountPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  const accounts = readAccounts();
  const idx = accounts.findIndex((a) => a.id === userId);
  if (idx === -1) return { ok: false, error: 'Conta não encontrada.' };
  if (accounts[idx].passwordHash === '__server_verified__') {
    return {
      ok: false,
      error: 'A senha da conta de teste é gerenciada apenas no servidor.',
    };
  }
  if (accounts[idx].passwordHash !== encodePassword(currentPassword)) {
    return { ok: false, error: 'Senha atual incorreta.' };
  }
  if (newPassword.length < 6) {
    return { ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
  }
  accounts[idx] = {
    ...accounts[idx],
    passwordHash: encodePassword(newPassword),
  };
  writeAccounts(accounts);
  return { ok: true };
}

export function saveUserPlayerAndTransactions(
  userId: string,
  playerState: PlayerState,
  transactions: LedgerTransaction[]
): void {
  updateAccountState(userId, (acc) => ({
    ...acc,
    name: playerState.name,
    email: playerState.email || acc.email,
    phoneDigits: playerState.phoneDigits || acc.phoneDigits,
    pixKey: playerState.pixKey || acc.pixKey,
    avatarUrl: playerState.avatarUrl,
    playerState,
    transactions,
  }));
}

export function updateAccountPayerDetails(
  userId: string,
  details: { name: string; email: string; cpfDigits: string; phoneDigits: string }
): UserAccount | null {
  const cleanName = details.name.trim().replace(/\s+/g, ' ');
  const cleanEmail = details.email.trim().toLowerCase();
  const cleanCpf = details.cpfDigits.replace(/\D/g, '');
  const cleanPhone = normalizePhoneDigits(details.phoneDigits);
  const maskedCpf = isValidCPF(cleanCpf) ? maskCPF(cleanCpf) : undefined;

  return updateAccountState(userId, (acc) => ({
    ...acc,
    name: cleanName.length >= 3 ? cleanName : acc.name,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ? cleanEmail : acc.email,
    cpfDigits: isValidCPF(cleanCpf) ? cleanCpf : acc.cpfDigits,
    cpfMasked: maskedCpf || acc.cpfMasked,
    phoneDigits: isValidPhone(cleanPhone) ? cleanPhone : acc.phoneDigits,
    playerState: {
      ...acc.playerState,
      name: cleanName.length >= 3 ? cleanName : acc.playerState.name,
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) ? cleanEmail : acc.playerState.email,
      cpfMasked: maskedCpf || acc.playerState.cpfMasked,
      phoneDigits: isValidPhone(cleanPhone) ? cleanPhone : acc.playerState.phoneDigits,
    },
  }));
}
