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

/**
 * One-click PIX generation via backend proxy (/api/pix/create -> Pantera Pay).
 */
export async function createPixDeposit(
  amountCents: number,
  customer?: { name?: string; email?: string; phone?: string; document?: string }
): Promise<PixDepositResult> {
  try {
    const tracking = collectTrackingFromUrl();
    const res = await fetch('/api/pix/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amountCents, customer, ...(tracking ? { tracking } : {}) }),
    });

    const rawText = await res.text();
    let data: Record<string, unknown> = {};
    let parsedJson = false;
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
          parsedJson = true;
        }
      } catch {
        parsedJson = false;
      }
    }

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
  } catch {
    return {
      success: false,
      error: 'Não foi possível conectar ao servidor de pagamentos PIX no momento. Tente novamente em instantes.',
      errorCode: 'NETWORK_ERROR',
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
    const res = await fetch(`/api/pix/status?id=${encodeURIComponent(id)}`, {
      method: 'GET',
      cache: 'no-store',
    });

    if (!res.ok) {
      return { isPaid: false, status: 'pending' };
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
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
