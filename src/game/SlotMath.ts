import { PAYLINES, SYMBOL_DEFS, SYMBOL_ORDER } from './config';
import { Matrix3x3, SymbolId, WinTier, WinningLineInfo } from './types';

export function pickSpinStripSymbol(
  respinTargetSymbol?: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null
): SymbolId {
  if (respinTargetSymbol) {
    // During Tigre da Sorte respin, reels show ONLY BLANK, WILD, or target symbol
    const r = Math.random();
    if (r < 0.56) return 'BLANK';
    if (r < 0.88) return respinTargetSymbol;
    return 'WILD';
  }
  const idx = Math.floor(Math.random() * SYMBOL_ORDER.length);
  // Keep Mystery Card visibly exciting but sparse on visual spinning strip
  if (SYMBOL_ORDER[idx] === 'MYSTERY_CARD' && Math.random() < 0.6) {
    return 'ORANGE';
  }
  return SYMBOL_ORDER[idx];
}

export function shouldTriggerSuspense(
  col0: [SymbolId, SymbolId, SymbolId],
  col1: [SymbolId, SymbolId, SymbolId]
): boolean {
  for (const [, row0, row1] of [
    ...PAYLINES.map((p, idx) => [idx, p[0], p[1]] as const),
  ]) {
    const s0 = col0[row0];
    const s1 = col1[row1];
    if (s0 === 'BLANK' || s1 === 'BLANK' || s0 === 'MYSTERY_CARD' || s1 === 'MYSTERY_CARD') {
      continue;
    }
    if (s0 === s1 || s0 === 'WILD' || s1 === 'WILD') {
      return true;
    }
  }
  return false;
}

export function shouldTriggerRespinSuspense(lockedMask: boolean[][]): boolean {
  let lockedCount = 0;
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      if (lockedMask[c]?.[r]) lockedCount++;
    }
  }
  return lockedCount >= 7 && lockedCount < 9;
}

export function getWinTier(
  totalWinCents: number,
  betCents: number,
  isFullScreenWin: boolean
): WinTier {
  if (totalWinCents <= 0) return 'NONE';
  if (totalWinCents < betCents) return 'LDW';
  if (isFullScreenWin) return 'FULL_SCREEN';
  const ratio = betCents > 0 ? totalWinCents / betCents : 0;
  if (ratio >= 25) return 'MEGA_WIN';
  if (ratio >= 6) return 'BIG_WIN';
  return 'NORMAL';
}

export function getWinTierLabel(tier: WinTier): string {
  switch (tier) {
    case 'FULL_SCREEN':
      return '10× TELA CHEIA!';
    case 'MEGA_WIN':
      return 'MEGA WIN';
    case 'BIG_WIN':
      return 'BIG WIN';
    case 'NORMAL':
      return 'VITÓRIA!';
    case 'LDW':
      return 'PRÊMIO NA LINHA';
    default:
      return '';
  }
}

export function evaluatePaylinesClient(matrix: Matrix3x3, betCents: number): {
  winningLines: WinningLineInfo[];
  isFullScreenWin: boolean;
  totalWinCents: number;
} {
  const winningLines: WinningLineInfo[] = [];

  PAYLINES.forEach((line, lineIndex) => {
    const s0 = matrix[0][line[0]];
    const s1 = matrix[1][line[1]];
    const s2 = matrix[2][line[2]];
    const lineSyms = [s0, s1, s2];
    if (lineSyms.includes('BLANK') || lineSyms.includes('MYSTERY_CARD')) return;

    const nonWilds = lineSyms.filter(
      (s): s is Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> =>
        s !== 'WILD' && s !== 'MYSTERY_CARD' && s !== 'BLANK'
    );
    let matched: Exclude<SymbolId, 'MYSTERY_CARD' | 'BLANK'> | null = null;
    if (nonWilds.length === 0) matched = 'WILD';
    else if (nonWilds.every((s) => s === nonWilds[0])) matched = nonWilds[0];

    if (matched) {
      const mult = SYMBOL_DEFS[matched].payout;
      winningLines.push({
        lineIndex,
        line_id: lineIndex + 1,
        symbol: matched,
        multiplier: mult,
        winCents: Math.round(betCents * mult),
        cells: [
          [0, line[0]],
          [1, line[1]],
          [2, line[2]],
        ],
      });
    }
  });

  const allCells = matrix.flat();
  const hasBlankOrMystery = allCells.includes('BLANK') || allCells.includes('MYSTERY_CARD');
  const distinctNonWild = Array.from(
    new Set(allCells.filter((s) => s !== 'WILD' && s !== 'BLANK' && s !== 'MYSTERY_CARD'))
  );
  const isFullScreenWin = !hasBlankOrMystery && distinctNonWild.length <= 1 && winningLines.length === 5;
  const rawTotal = winningLines.reduce((sum, l) => sum + l.winCents, 0);

  return {
    winningLines,
    isFullScreenWin,
    totalWinCents: isFullScreenWin ? rawTotal * 10 : rawTotal,
  };
}
