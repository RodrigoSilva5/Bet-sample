import { handleFortuneTigerSpin } from '../../server/fortuneTiger.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ success: false, error: 'Method not allowed' }, { status: 405 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const result = handleFortuneTigerSpin({
    betCents: body.betCents,
    availableBalanceCents: body.availableBalanceCents,
    withdrawableBalanceCents: body.withdrawableBalanceCents,
    lockedBalanceCents: body.lockedBalanceCents,
    userId: body.userId,
    consecutiveLosses: body.consecutiveLosses,
    sessionNetCents: body.sessionNetCents,
    spinVelocity: body.spinVelocity,
    rolloverTargetCents: body.rolloverTargetCents,
    rolloverCurrentCents: body.rolloverCurrentCents,
    hasFirstDeposit: body.hasFirstDeposit,
    depositCount: body.depositCount,
    daysElapsed: body.daysElapsed,
    distinctDaysPlayed: body.distinctDaysPlayed,
  });

  return Response.json(result.body, { status: result.status });
}
