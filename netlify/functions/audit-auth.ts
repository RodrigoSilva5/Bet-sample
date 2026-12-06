import {
  handleAuditSessionCheck,
  handleAuditSetup,
  handleAuditStatus,
  handleAuditVerify,
} from '../../server/auditAuth.ts';

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const action = url.searchParams.get('action') || '';
  const path = url.pathname;

  if (req.method === 'GET') {
    if (path.endsWith('/session') || action === 'session') {
      const res = handleAuditSessionCheck(req.headers.get('authorization'));
      return Response.json(res.body, {
        status: res.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const res = handleAuditStatus();
    return Response.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  if (req.method !== 'POST') {
    return Response.json({ ok: false, error: 'Method not allowed' }, { status: 405 });
  }

  let body: { accessKey?: unknown } = {};
  try {
    body = (await req.json()) as { accessKey?: unknown };
  } catch {
    body = {};
  }

  if (path.endsWith('/setup') || action === 'setup') {
    const res = handleAuditSetup({ accessKey: body.accessKey });
    return Response.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const clientIp =
    req.headers.get('x-nf-client-connection-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'netlify';

  const res = handleAuditVerify({ accessKey: body.accessKey, clientIp });
  return Response.json(res.body, {
    status: res.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
