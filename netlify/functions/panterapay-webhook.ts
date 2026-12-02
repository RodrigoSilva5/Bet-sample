import { handleWebhook } from '../../server/panteraPay.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ received: false, error: 'Method not allowed' }, { status: 405 });
  }

  const url = new URL(req.url);
  const token =
    url.searchParams.get('token') ||
    req.headers.get('x-webhook-token') ||
    req.headers.get('x-webhook-secret') ||
    '';
  let payload: unknown = null;

  try {
    payload = await req.json();
  } catch {
    payload = null;
  }

  const result = await handleWebhook({ token, payload });
  return Response.json(result.body, { status: result.status });
}
