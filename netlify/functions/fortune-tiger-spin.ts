import { handleFortuneTigerSpin } from '../../server/fortuneTiger.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ success: false, error: 'Method not allowed' }, { status: 405 });
  }

  let body: { betCents?: unknown; availableBalanceCents?: unknown } = {};
  try {
    body = (await req.json()) as { betCents?: unknown; availableBalanceCents?: unknown };
  } catch {
    body = {};
  }

  const result = handleFortuneTigerSpin({
    betCents: body.betCents,
    availableBalanceCents: body.availableBalanceCents,
  });

  return Response.json(result.body, { status: result.status });
}
