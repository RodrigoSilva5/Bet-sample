import QRCode from 'qrcode';

/**
 * Pantera Pay Client SDK (Proxy-Only)
 * Communicates strictly with our backend proxy routes (/api/pix/create, /api/pix/status).
 * Never stores API keys or webhook secrets in the browser.
 */

export interface PixDepositData {
  code: string;
  image: string;
  expiresAt?: string;
}

export type PixDepositResult =
  | {
      success: true;
      transactionId: string;
      status: string;
      amountCents: number;
      pix: PixDepositData;
    }
  | {
      success: false;
      error: string;
      statusCode?: number;
      errorCode?: string;
      diagnosticId?: string;
    };

export interface PixStatusResult {
  isPaid: boolean;
  isFailed?: boolean;
  status: string;
  redirectUrl?: string;
}

export function sanitizePixCode(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, '').trim();
}

/**
 * Parses Brazilian currency inputs ("110", "110,50", "110.50", "1.100,00") into exact integer centavos.
 */
export function parseBRLInputToCents(raw: string): number {
  const cleaned = raw.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;

  let cents = 0;

  if (cleaned.includes(',')) {
    const lastComma = cleaned.lastIndexOf(',');
    const intPart = cleaned.slice(0, lastComma).replace(/[.,]/g, '');
    const decPart = cleaned
      .slice(lastComma + 1)
      .replace(/[.,]/g, '')
      .slice(0, 2)
      .padEnd(2, '0');
    cents = Number(intPart || '0') * 100 + Number(decPart || '0');
  } else if (cleaned.includes('.')) {
    const dotParts = cleaned.split('.');
    if (dotParts.length > 2) {
      const intDigits = cleaned.replace(/\./g, '');
      cents = Number(intDigits || '0') * 100;
    } else {
      const [left, right] = dotParts;
      if (right.length === 3 && left.length >= 1 && left !== '0') {
        cents = Number(`${left}${right}` || '0') * 100;
      } else {
        cents = Number(left || '0') * 100 + Number(right.slice(0, 2).padEnd(2, '0') || '0');
      }
    }
  } else {
    cents = Number(cleaned) * 100;
  }

  if (!Number.isSafeInteger(cents) || cents < 0) return 0;
  return Math.min(cents, 100000000);
}

export async function renderPixQrDataUrl(code: string): Promise<string> {
  const cleanCode = sanitizePixCode(code);
  if (!cleanCode) return '';
  return QRCode.toDataURL(cleanCode, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0e0f12',
      light: '#ffffff',
    },
  });
}

export function buildSafeRedirectUrl(rawRedirectUrl: string): string | null {
  try {
    const target = new URL(rawRedirectUrl);
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      return null;
    }

    if (typeof window !== 'undefined' && window.location.search) {
      const currentParams = new URLSearchParams(window.location.search);
      currentParams.forEach((value, key) => {
        if (!target.searchParams.has(key)) {
          target.searchParams.set(key, value);
        }
      });
    }

    return target.toString();
  } catch {
    return null;
  }
}

export async function copyTextToClipboard(
  text: string,
  inputElement?: HTMLInputElement | null
): Promise<boolean> {
  const clean = sanitizePixCode(text);
  if (!clean) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(clean);
      return true;
    } catch {
      // Blocked by iframe permissions or browser policy — fall back to DOM selection
    }
  }

  try {
    if (inputElement) {
      inputElement.focus();
      inputElement.select();
      inputElement.setSelectionRange(0, clean.length);
      if (document.execCommand('copy')) {
        return true;
      }
    }
  } catch {
    // Continue to textarea fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = clean;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.width = '2em';
    textarea.style.height = '2em';
    textarea.style.padding = '0';
    textarea.style.border = 'none';
    textarea.style.outline = 'none';
    textarea.style.boxShadow = 'none';
    textarea.style.background = 'transparent';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, clean.length);

    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

function collectTrackingFromUrl(): Record<string, string> | undefined {
  if (typeof window === 'undefined' || !window.location.search) return undefined;
  const params = new URLSearchParams(window.location.search);
  const tracking: Record<string, string> = {};
  for (const key of ['utm_source', 'utm_campaign', 'utm_medium', 'utm_content', 'utm_term', 'src', 'sck']) {
    const val = params.get(key)?.trim();
    if (val) {
      tracking[key] = val.slice(0, 120);
    }
  }
  return Object.keys(tracking).length > 0 ? tracking : undefined;
}

function isHtmlPayload(contentType: string | null, rawText: string): boolean {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) return true;
  const trimmed = rawText.trimStart().toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
}

function parseJsonObjectResponse(rawText: string): { parsedJson: boolean; data: Record<string, unknown> } {
  if (!rawText) return { parsedJson: false, data: {} };
  try {
    const parsed = JSON.parse(rawText);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { parsedJson: true, data: parsed as Record<string, unknown> };
    }
  } catch {
    // Non-JSON payload
  }
  return { parsedJson: false, data: {} };
}

/**
 * One-click PIX generation via backend proxy (/api/pix/create -> Pantera Pay).
 */
export async function createPixDeposit(
  amountCents: number,
  customer?: { name?: string; email?: string; phone?: string; document?: string }
): Promise<PixDepositResult> {
  try {
    const tracking = collectTrackingFromUrl();
    const requestBody = JSON.stringify({ amountCents, customer, ...(tracking ? { tracking } : {}) });
    const postToEndpoint = async (endpoint: string) => {
      const signal =
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(30000)
          : undefined;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: requestBody,
        ...(signal ? { signal } : {}),
      });
      const rawText = await response.text();
      const { parsedJson, data } = parseJsonObjectResponse(rawText);
      const htmlResponse = isHtmlPayload(response.headers?.get('content-type') ?? null, rawText);
      return { response, parsedJson, data, htmlResponse };
    };

    let attempt = await postToEndpoint('/api/pix/create');
    if (
      !attempt.parsedJson &&
      (attempt.response.status === 200 || attempt.response.status === 404 || attempt.htmlResponse)
    ) {
      try {
        const fallbackAttempt = await postToEndpoint('/.netlify/functions/pix-create');
        if (fallbackAttempt.parsedJson) {
          attempt = fallbackAttempt;
        }
      } catch {
        // Keep original attempt details if fallback fails
      }
    }

    const { response: res, parsedJson, data, htmlResponse } = attempt;

    if (!res.ok || data.success !== true) {
      const serverError = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
      const serverErrorCode = typeof data.errorCode === 'string' ? data.errorCode : undefined;
      const diagnosticId = typeof data.diagnosticId === 'string' ? data.diagnosticId : undefined;

      if (!parsedJson) {
        const proxyMessage =
          res.status === 403
            ? 'Acesso bloqueado pelo servidor/proxy (HTTP 403). Recarregue a página ou verifique se a rota /api/pix/create está liberada no ambiente.'
            : res.status === 404
              ? 'Serviço de pagamentos PIX não encontrado no servidor (HTTP 404). Verifique o deploy das funções na Netlify.'
              : res.status === 502 || res.status === 504
                ? `O servidor de pagamentos demorou para responder (HTTP ${res.status}). Tente novamente em alguns segundos.`
                : htmlResponse || res.status === 200
                  ? `O servidor retornou HTML em vez da API PIX (HTTP ${res.status}). Recarregue a página ou verifique se o backend/funções da Netlify está ativo.`
                  : `Resposta inválida do servidor de pagamentos (HTTP ${res.status}). Tente novamente em instantes.`;

        return {
          success: false,
          error: proxyMessage,
          statusCode: res.status,
          errorCode: 'PROXY_HTTP_ERROR',
        };
      }

      return {
        success: false,
        error: serverError || `Erro HTTP ${res.status} ao gerar cobrança PIX.`,
        statusCode: res.status,
        errorCode: serverErrorCode,
        diagnosticId,
      };
    }

    const pixCode = typeof data.pixCode === 'string' ? sanitizePixCode(data.pixCode) : '';
    const transactionId = typeof data.transactionId === 'string' ? data.transactionId : '';

    if (!pixCode || !transactionId) {
      return {
        success: false,
        error: 'Resposta incompleta do servidor ao gerar o QR Code PIX.',
        errorCode: 'INVALID_GATEWAY_RESPONSE',
      };
    }

    const qrImage =
      typeof data.qrImage === 'string' && data.qrImage.trim()
        ? data.qrImage.trim()
        : await renderPixQrDataUrl(pixCode);

    const expiresAt =
      typeof data.expiresAt === 'string' && !Number.isNaN(Date.parse(data.expiresAt))
        ? data.expiresAt
        : new Date(Date.now() + 15 * 60 * 1000).toISOString();

    return {
      success: true,
      transactionId,
      status: typeof data.status === 'string' ? data.status : 'pending',
      amountCents: typeof data.amountCents === 'number' ? data.amountCents : amountCents,
      pix: {
        code: pixCode,
        image: qrImage,
        expiresAt,
      },
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      success: false,
      error: isTimeout
        ? 'O servidor de pagamentos demorou mais que o esperado para responder. Tente novamente em instantes.'
        : 'Não foi possível conectar ao servidor de pagamentos PIX no momento. Tente novamente em instantes.',
      ...(isTimeout ? { statusCode: 504, errorCode: 'GATEWAY_TIMEOUT' } : { errorCode: 'NETWORK_ERROR' }),
    };
  }
}

/**
 * Polls real payment status via backend proxy (/api/pix/status?id=...).
 */
export async function checkPixStatus(id: string): Promise<PixStatusResult> {
  if (!id) {
    return { isPaid: false, status: 'pending' };
  }

  try {
    const encodedId = encodeURIComponent(id);
    const fetchStatusEndpoint = async (endpoint: string) => {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      const rawText = await response.text();
      const { parsedJson, data } = parseJsonObjectResponse(rawText);
      const htmlResponse = isHtmlPayload(response.headers?.get('content-type') ?? null, rawText);
      return { response, parsedJson, data, htmlResponse };
    };

    let attempt = await fetchStatusEndpoint(`/api/pix/status?id=${encodedId}`);
    if (
      !attempt.parsedJson &&
      (attempt.response.status === 200 || attempt.response.status === 404 || attempt.htmlResponse)
    ) {
      try {
        const fallbackAttempt = await fetchStatusEndpoint(`/.netlify/functions/pix-status?id=${encodedId}`);
        if (fallbackAttempt.parsedJson) {
          attempt = fallbackAttempt;
        }
      } catch {
        // Keep primary result
      }
    }

    if (!attempt.response.ok || !attempt.parsedJson) {
      return { isPaid: false, status: 'pending' };
    }

    const data = attempt.data;
    const status = String(data.status || 'pending').toLowerCase();

    if (status === 'paid' || status === 'approved') {
      const safeRedirect =
        typeof data.redirect_url === 'string'
          ? buildSafeRedirectUrl(data.redirect_url) || undefined
          : undefined;
      return {
        isPaid: true,
        status: 'paid',
        redirectUrl: safeRedirect,
      };
    }

    if (status === 'failed' || status === 'expired') {
      return { isPaid: false, isFailed: true, status };
    }

    return { isPaid: false, status };
  } catch {
    return { isPaid: false, status: 'pending' };
  }
}
