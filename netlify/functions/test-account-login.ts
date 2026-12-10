import {
  handleTestAccountLogin,
  handleTestAccountSessionCheck,
  handleTestAccountSetup,
  handleTestAccountStatus,
} from '../../server/testAccountAuth.ts';

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const action = url.searchParams.get('action') || '';
  const path = url.pathname;

  if (req.method === 'GET') {
    if (path.endsWith('/session') || action === 'session') {
      const res = handleTestAccountSessionCheck(req.headers.get('authorization'));
      return Response.json(res.body, {
        status: res.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const res = handleTestAccountStatus();
    return Response.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  if (req.method !== 'POST') {
    return Response.json({ ok: false, error: 'Method not allowed' }, { status: 405 });
  }

  let body: { login?: unknown; identifier?: unknown; password?: unknown } = {};
  try {
    body = (await req.json()) as { login?: unknown; identifier?: unknown; password?: unknown };
  } catch {
    body = {};
  }

  if (path.endsWith('/setup') || action === 'setup') {
    const res = handleTestAccountSetup({ login: body.login ?? body.identifier, password: body.password });
    return Response.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const clientIp =
    req.headers.get('x-nf-client-connection-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'netlify';

  const res = handleTestAccountLogin({
    identifier: body.identifier ?? body.login,
    password: body.password,
    clientIp,
  });
  return Response.json(res.body, {
    status: res.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
