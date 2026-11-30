import { handleWebhook } from '../../server/flevoPay.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ received: false, error: 'Method not allowed' }, { status: 405 });
  }

  const url = new URL(req.url);
  const token = url.searchParams.get('token') || '';
  let payload: unknown = null;

  try {
    payload = await req.json();
  } catch {
    payload = null;
  }

  const result = await handleWebhook({ token, payload });
  return Response.json(result.body, { status: result.status });
}
