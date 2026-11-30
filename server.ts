import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { handleCheckStatus, handleCreatePix, handleWebhook } from './server/flevoPay.ts';
import { handleFortuneTigerSpin } from './server/fortuneTiger.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const createPixRoute: express.RequestHandler = async (req, res) => {
    const result = await handleCreatePix({
      amountCents: req.body?.amountCents,
      description: req.body?.description,
    });
    res.status(result.status).json(result.body);
  };

  const checkStatusRoute: express.RequestHandler = async (req, res) => {
    const hashParam = typeof req.query.hash === 'string' ? req.query.hash : '';
    const result = await handleCheckStatus({ hash: hashParam });
    res.status(result.status).json(result.body);
  };

  const webhookRoute: express.RequestHandler = async (req, res) => {
    const tokenParam = typeof req.query.token === 'string' ? req.query.token : '';
    const result = await handleWebhook({ token: tokenParam, payload: req.body });
    res.status(result.status).json(result.body);
  };

  const fortuneTigerSpinRoute: express.RequestHandler = (req, res) => {
    const result = handleFortuneTigerSpin({
      betCents: req.body?.betCents,
      availableBalanceCents: req.body?.availableBalanceCents,
    });
    res.status(result.status).json(result.body);
  };

  // Primary PIX proxy & webhook endpoints
  app.post('/api/pix/create', createPixRoute);
  app.post('/api/flevopay/create_pix', createPixRoute);

  app.get('/api/pix/status', checkStatusRoute);
  app.get('/api/flevopay/check_status', checkStatusRoute);

  app.post('/webhooks/FlevoPay', webhookRoute);
  app.post('/webhooks/flevopay', webhookRoute);

  // Authoritative slot spin endpoint
  app.post('/api/slots/fortune-tiger/spin', fortuneTigerSpinRoute);

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        port: PORT,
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
    console.log(`Vortex Bet server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
