import { handleCreatePix } from '../../server/flevoPay.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ success: false, error: 'Method not allowed' }, { status: 405 });
  }

  let body: { amountCents?: unknown; description?: unknown } = {};
  try {
    body = (await req.json()) as { amountCents?: unknown; description?: unknown };
  } catch {
    body = {};
  }

  const result = await handleCreatePix({
    amountCents: body.amountCents,
    description: body.description,
  });
  return Response.json(result.body, { status: result.status });
}
