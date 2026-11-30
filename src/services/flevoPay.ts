import QRCode from 'qrcode';

/**
 * FlevoPay Client SDK (Proxy-Only)
 * Communicates strictly with our backend proxy routes (/api/pix/create, /api/pix/status).
 * Never stores API keys, product hashes, or upsell URLs in the browser.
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
    };

export interface PixStatusResult {
  isPaid: boolean;
  status: string;
  redirectUrl?: string;
}

export function sanitizePixCode(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, '').trim();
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

/**
 * One-click PIX generation via backend proxy (/api/pix/create).
 */
export async function createPixDeposit(amountCents: number): Promise<PixDepositResult> {
  try {
    const res = await fetch('/api/pix/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amountCents }),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok || data.success !== true) {
      return {
        success: false,
        error:
          (typeof data.error === 'string' && data.error.trim()) ||
          `Erro HTTP ${res.status} ao gerar cobrança PIX.`,
        statusCode: res.status,
        errorCode: typeof data.errorCode === 'string' ? data.errorCode : undefined,
      };
    }

    const pixCode = typeof data.pixCode === 'string' ? sanitizePixCode(data.pixCode) : '';
    const transactionId = typeof data.transactionId === 'string' ? data.transactionId : '';

    if (!pixCode || !transactionId) {
      return {
        success: false,
        error: 'Resposta incompleta do servidor ao gerar o QR Code PIX.',
      };
    }

    const qrImage =
      typeof data.qrImage === 'string' && data.qrImage.trim()
        ? data.qrImage.trim()
        : await renderPixQrDataUrl(pixCode);

    return {
      success: true,
      transactionId,
      status: typeof data.status === 'string' ? data.status : 'pending',
      amountCents: typeof data.amountCents === 'number' ? data.amountCents : amountCents,
      pix: {
        code: pixCode,
        image: qrImage,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      },
    };
  } catch {
    return {
      success: false,
      error: 'Não foi possível conectar ao servidor de pagamentos PIX no momento. Tente novamente em instantes.',
    };
  }
}

/**
 * Polls real payment status via backend proxy (/api/pix/status?hash=...).
 */
export async function checkPixStatus(hash: string): Promise<PixStatusResult> {
  if (!hash) {
    return { isPaid: false, status: 'pending' };
  }

  try {
    const res = await fetch(`/api/pix/status?hash=${encodeURIComponent(hash)}`, {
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

    return { isPaid: false, status };
  } catch {
    return { isPaid: false, status: 'pending' };
  }
}
