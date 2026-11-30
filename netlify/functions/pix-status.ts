import { handleCheckStatus } from '../../server/flevoPay.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'GET') {
    return Response.json({ status: 'error', error: 'Method not allowed' }, { status: 405 });
  }

  const url = new URL(req.url);
  const hash = url.searchParams.get('hash') || '';
  const result = await handleCheckStatus({ hash });
  return Response.json(result.body, { status: result.status });
}
