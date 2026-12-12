import { handleSheetsTrackingEvent, type SheetsTrackingInput } from '../../server/sheetsTracking.ts';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json(
      { ok: false, error: 'Method not allowed' },
      { status: 405, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: SheetsTrackingInput = {};
  try {
    body = (await req.json()) as SheetsTrackingInput;
  } catch {
    return Response.json(
      { ok: false, error: 'Invalid JSON payload' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const result = await handleSheetsTrackingEvent(body);
  return Response.json(result.body, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
