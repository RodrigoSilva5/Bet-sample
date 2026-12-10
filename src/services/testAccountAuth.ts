import { UserAccount } from '../types/casino';

export interface TestAccountStatusResponse {
  ok: boolean;
  configured: boolean;
  mode: 'env' | 'claimed' | 'setup_required';
}

export type TestAccountAuthResponse =
  | {
      ok: true;
      mode: 'env' | 'claimed';
      token: string;
      expiresAt: number;
      account: UserAccount;
    }
  | {
      ok: false;
      error: string;
      errorCode?: string;
      statusCode?: number;
    };

async function callWithFallback(
  primaryUrl: string,
  fallbackUrl: string,
  init: RequestInit
): Promise<{ status: number; data: Record<string, unknown> }> {
  const execute = async (url: string) => {
    const res = await fetch(url, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.headers || {}),
      },
      cache: 'no-store',
    });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    let parsedJson = false;
    if (text) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
          parsedJson = true;
        }
      } catch {
        parsedJson = false;
      }
    }
    return { status: res.status, data, parsedJson };
  };

  let attempt = await execute(primaryUrl);
  if (!attempt.parsedJson && (attempt.status === 200 || attempt.status === 404)) {
    try {
      const fb = await execute(fallbackUrl);
      if (fb.parsedJson) attempt = fb;
    } catch {
      // keep primary
    }
  }
  return { status: attempt.status, data: attempt.data };
}

export async function fetchTestAccountStatus(): Promise<TestAccountStatusResponse> {
  try {
    const { data } = await callWithFallback(
      '/api/auth/test-account/status',
      '/.netlify/functions/test-account-login?action=status',
      { method: 'GET' }
    );
    const mode =
      data.mode === 'env' || data.mode === 'claimed' || data.mode === 'setup_required'
        ? data.mode
        : 'setup_required';
    return {
      ok: Boolean(data.ok),
      configured: Boolean(data.configured),
      mode,
    };
  } catch {
    return { ok: false, configured: false, mode: 'setup_required' };
  }
}

export async function setupServerTestAccount(params: {
  login: string;
  password: string;
}): Promise<TestAccountAuthResponse> {
  try {
    const { status, data } = await callWithFallback(
      '/api/auth/test-account/setup',
      '/.netlify/functions/test-account-login?action=setup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      }
    );
    if (data.ok === true && data.account && typeof data.token === 'string') {
      return {
        ok: true,
        mode: 'claimed',
        token: data.token,
        expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 8 * 3600 * 1000,
        account: data.account as UserAccount,
      };
    }
    return {
      ok: false,
      error:
        typeof data.error === 'string' && data.error
          ? data.error
          : 'Não foi possível configurar a conta de teste.',
      errorCode: typeof data.errorCode === 'string' ? data.errorCode : undefined,
      statusCode: status,
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de conexão ao configurar a conta de teste.',
    };
  }
}

export async function loginServerTestAccount(params: {
  identifier: string;
  password: string;
}): Promise<TestAccountAuthResponse> {
  try {
    const { status, data } = await callWithFallback(
      '/api/auth/test-account/login',
      '/.netlify/functions/test-account-login?action=login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      }
    );
    if (data.ok === true && data.account && typeof data.token === 'string') {
      return {
        ok: true,
        mode: data.mode === 'env' ? 'env' : 'claimed',
        token: data.token,
        expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 8 * 3600 * 1000,
        account: data.account as UserAccount,
      };
    }
    return {
      ok: false,
      error:
        typeof data.error === 'string' && data.error
          ? data.error
          : 'Login ou senha inválidos.',
      errorCode: typeof data.errorCode === 'string' ? data.errorCode : undefined,
      statusCode: status,
    };
  } catch {
    return {
      ok: false,
      error: 'Não foi possível validar as credenciais no servidor.',
    };
  }
}
