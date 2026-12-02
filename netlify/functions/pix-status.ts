import { handleCheckStatus } from '../../server/panteraPay.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'GET') {
    return Response.json({ status: 'error', error: 'Method not allowed' }, { status: 405 });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get('id') || url.searchParams.get('hash') || '';
  const result = await handleCheckStatus({ id });
  return Response.json(result.body, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
