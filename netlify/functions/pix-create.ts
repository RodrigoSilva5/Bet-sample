import { handleCreatePix } from '../../server/panteraPay.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ success: false, error: 'Method not allowed' }, { status: 405 });
  }

  let body: { amountCents?: unknown; description?: unknown; customer?: unknown; tracking?: unknown } = {};
  try {
    body = (await req.json()) as {
      amountCents?: unknown;
      description?: unknown;
      customer?: unknown;
      tracking?: unknown;
    };
  } catch {
    body = {};
  }

  let requestOrigin: string | undefined;
  try {
    const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    if (forwardedProto && forwardedHost) {
      requestOrigin = `${forwardedProto}://${forwardedHost}`;
    } else {
      requestOrigin = new URL(req.url).origin;
    }
  } catch {
    requestOrigin = undefined;
  }

  const result = await handleCreatePix({
    amountCents: body.amountCents,
    description: body.description,
    customer: body.customer,
    tracking: body.tracking,
    requestOrigin,
  });
  return Response.json(result.body, { status: result.status });
}
