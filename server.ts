import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { handleCheckStatus, handleCreatePix, handlePixHealth, handleWebhook } from './server/panteraPay.ts';
import { handleFortuneTigerSpin } from './server/fortuneTiger.ts';
import { handleAeroCrashRound } from './server/aeroCrash.ts';
import {
  handleAuditSessionCheck,
  handleAuditSetup,
  handleAuditStatus,
  handleAuditVerify,
} from './server/auditAuth.ts';
import {
  handleTestAccountLogin,
  handleTestAccountSessionCheck,
  handleTestAccountSetup,
  handleTestAccountStatus,
} from './server/testAccountAuth.ts';
import { handleSheetsTrackingEvent } from './server/sheetsTracking.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const createPixRoute: express.RequestHandler = async (req, res) => {
    try {
      const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
      const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || '';
      const requestOrigin = host ? `${proto}://${host}` : undefined;
      const result = await handleCreatePix({
        amountCents: req.body?.amountCents,
        description: req.body?.description,
        customer: req.body?.customer,
        tracking: req.body?.tracking,
        requestOrigin,
      });
      res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
    } catch {
      res.set('Cache-Control', 'no-store').status(502).json({
        success: false,
        errorCode: 'GATEWAY_UNREACHABLE',
        error: 'Erro interno ao processar cobrança PIX. Tente novamente em instantes.',
      });
    }
  };

  const checkStatusRoute: express.RequestHandler = async (req, res) => {
    try {
      const idParam =
        typeof req.query.id === 'string'
          ? req.query.id
          : typeof req.query.hash === 'string'
            ? req.query.hash
            : '';
      const result = await handleCheckStatus({ id: idParam });
      res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
    } catch {
      res.set('Cache-Control', 'no-store').status(200).json({ status: 'pending' });
    }
  };

  const webhookRoute: express.RequestHandler = async (req, res) => {
    try {
      const headerToken =
        (req.headers['x-webhook-token'] as string | undefined) ||
        (req.headers['x-webhook-secret'] as string | undefined) ||
        '';
      const tokenParam = typeof req.query.token === 'string' ? req.query.token : headerToken;
      const result = await handleWebhook({ token: tokenParam, payload: req.body });
      res.status(result.status).json(result.body);
    } catch {
      res.status(500).json({ received: false, error: 'Erro ao processar webhook.' });
    }
  };

  const fortuneTigerSpinRoute: express.RequestHandler = (req, res) => {
    const result = handleFortuneTigerSpin({
      betCents: req.body?.betCents,
      availableBalanceCents: req.body?.availableBalanceCents,
      withdrawableBalanceCents: req.body?.withdrawableBalanceCents,
      lockedBalanceCents: req.body?.lockedBalanceCents,
      userId: req.body?.userId,
      consecutiveLosses: req.body?.consecutiveLosses,
      sessionNetCents: req.body?.sessionNetCents,
      spinVelocity: req.body?.spinVelocity,
      rolloverTargetCents: req.body?.rolloverTargetCents,
      rolloverCurrentCents: req.body?.rolloverCurrentCents,
      hasFirstDeposit: req.body?.hasFirstDeposit,
      depositCount: req.body?.depositCount,
      daysElapsed: req.body?.daysElapsed,
      distinctDaysPlayed: req.body?.distinctDaysPlayed,
    });
    res.status(result.status).json(result.body);
  };

  // Primary PIX proxy & Pantera Pay webhook endpoints
  app.post('/api/pix/create', createPixRoute);
  app.post('/api/panterapay/transactions', createPixRoute);

  app.get('/api/pix/status', checkStatusRoute);
  app.get('/api/panterapay/status', checkStatusRoute);
  app.get('/api/pix/health', (_req, res) => {
    const result = handlePixHealth();
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.post('/webhooks/panterapay', webhookRoute);
  app.post('/webhooks/PanteraPay', webhookRoute);

  // Authoritative slot spin endpoint
  app.post('/api/slots/fortune-tiger/spin', fortuneTigerSpinRoute);

  // Authoritative Aero crash round endpoint (dynamic linear RTP decay + high-variance curve)
  app.post('/api/crash/aero/round', (req, res) => {
    const result = handleAeroCrashRound({
      userId: req.body?.userId,
      hasFirstDeposit: req.body?.hasFirstDeposit,
      depositCount: req.body?.depositCount,
      daysElapsed: req.body?.daysElapsed,
      distinctDaysPlayed: req.body?.distinctDaysPlayed,
    });
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  // Restricted KPI & Audit access-key verification endpoints
  app.get('/api/audit/status', (_req, res) => {
    const result = handleAuditStatus();
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.post('/api/audit/setup', (req, res) => {
    const result = handleAuditSetup({ accessKey: req.body?.accessKey });
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.post('/api/audit/verify', (req, res) => {
    const clientIp =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'local';
    const result = handleAuditVerify({
      accessKey: req.body?.accessKey,
      clientIp,
    });
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.get('/api/audit/session', (req, res) => {
    const result = handleAuditSessionCheck(req.headers.authorization);
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  // Server-verified QA / Production Test Account endpoints (credentials stay in server env/scrypt only)
  app.get('/api/auth/test-account/status', (_req, res) => {
    const result = handleTestAccountStatus();
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.post('/api/auth/test-account/setup', (req, res) => {
    const result = handleTestAccountSetup({
      login: req.body?.login ?? req.body?.identifier,
      password: req.body?.password,
    });
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.post('/api/auth/test-account/login', (req, res) => {
    const clientIp =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.ip ||
      'local';
    const result = handleTestAccountLogin({
      identifier: req.body?.identifier ?? req.body?.login,
      password: req.body?.password,
      clientIp,
    });
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.get('/api/auth/test-account/session', (req, res) => {
    const result = handleTestAccountSessionCheck(req.headers.authorization);
    res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
  });

  app.post('/api/tracking/event', async (req, res) => {
    try {
      const result = await handleSheetsTrackingEvent(req.body ?? {});
      res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
    } catch {
      res.set('Cache-Control', 'no-store').status(502).json({
        ok: false,
        errorCode: 'SHEETS_UNREACHABLE',
      });
    }
  });

  // Never let unmatched /api/* or /webhooks/* requests fall through to SPA index.html (HTTP 200)
  app.all('/api/*', (req, res) => {
    res.set('Cache-Control', 'no-store').status(405).json({
      success: false,
      errorCode: 'PROXY_HTTP_ERROR',
      error: `Rota ou método de API inválido (${req.method} ${req.path}).`,
    });
  });

  app.all('/webhooks/*', (req, res) => {
    res.set('Cache-Control', 'no-store').status(405).json({
      received: false,
      error: `Método inválido para webhook (${req.method} ${req.path}).`,
    });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/webhooks/')) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 400;
      res.set('Cache-Control', 'no-store').status(status).json({
        success: false,
        errorCode: 'INVALID_REQUEST',
        error: 'Requisição JSON inválida enviada ao servidor.',
      });
      return;
    }
    next(err);
  });

  app.use(
    '/assets/game-opt',
    express.static(path.resolve(__dirname, 'public/assets/game-opt'), {
      maxAge: '7d',
      immutable: true,
    })
  );
  app.use(
    '/assets/aviator-opt',
    express.static(path.resolve(__dirname, 'public/assets/aviator-opt'), {
      maxAge: '7d',
      immutable: true,
    })
  );
  app.use(
    '/assets/xmas-opt',
    express.static(path.resolve(__dirname, 'public/assets/xmas-opt'), {
      maxAge: '7d',
      immutable: true,
    })
  );
  app.use(
    '/assets/aistudio',
    express.static(path.resolve(__dirname, 'public/assets/aistudio'), {
      maxAge: '1d',
    })
  );
  app.use(
    '/assets/xmas-guardians',
    express.static(path.resolve(__dirname, 'public/assets/xmas-guardians'), {
      maxAge: '1h',
    })
  );

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
        allowedHosts: true,
        ws: hmrDisabled ? false : { server: httpServer },
        ...(hmrDisabled ? { hmr: false } : {}),
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res
          .type('application/javascript; charset=utf-8')
          .set('Cache-Control', 'no-cache')
          .send(`import "/@vite/env";
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`89R server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
