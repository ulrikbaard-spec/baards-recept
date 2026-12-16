import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  if (
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    return true;
  }

  const match172 = host.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }

  return false;
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function recipeUrlProxyPlugin(): Plugin {
  return {
    name: 'recipe-url-proxy',
    configureServer(server) {
      server.middlewares.use(
        '/api/fetch-recipe-url',
        (req: IncomingMessage, res: ServerResponse) => {
          if (req.method !== 'POST') {
            sendJson(res, 405, { error: 'Endast POST stöds.' });
            return;
          }

          let rawBody = '';
          req.on('data', (chunk: Buffer) => {
            rawBody += chunk.toString('utf8');
            if (rawBody.length > 32768) {
              req.destroy();
            }
          });

          req.on('end', () => {
            void (async () => {
              try {
                const parsedBody = JSON.parse(rawBody || '{}') as { url?: string };
                const input = (parsedBody.url ?? '').trim();
                if (!input) {
                  sendJson(res, 400, { error: 'Klistra in en giltig webbadress.' });
                  return;
                }

                const targetUrl = new URL(
                  /^https?:\/\//i.test(input) ? input : `https://${input}`
                );

                if (
                  targetUrl.protocol !== 'http:' &&
                  targetUrl.protocol !== 'https:'
                ) {
                  sendJson(res, 400, {
                    error: 'Endast http- och https-länkar stöds.',
                  });
                  return;
                }

                if (isBlockedHostname(targetUrl.hostname)) {
                  sendJson(res, 400, {
                    error: 'Den adressen är inte tillåten.',
                  });
                  return;
                }

                const response = await fetch(targetUrl.toString(), {
                  headers: {
                    'User-Agent':
                      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
                    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
                  },
                  signal: AbortSignal.timeout(10000),
                });

                if (!response.ok) {
                  if (
                    response.status === 403 ||
                    response.status === 401 ||
                    response.headers.get('cf-mitigated')
                  ) {
                    sendJson(res, 400, {
                      error:
                        'Den här webbsidan blockerar automatisk hämtning (t.ex. Cloudflare-botskydd). Öppna receptet i webbläsaren, kopiera texten och använd "Klistra in text" nedan.',
                    });
                    return;
                  }
                  sendJson(res, 400, {
                    error: `Kunde inte hämta sidan (HTTP ${response.status}).`,
                  });
                  return;
                }

                const html = await response.text();
                sendJson(res, 200, {
                  html,
                  finalUrl: response.url || targetUrl.toString(),
                });
              } catch (err) {
                const msg =
                  err instanceof Error
                    ? err.message
                    : 'Kunde inte hämta receptlänken.';
                sendJson(res, 400, { error: msg });
              }
            })();
          });
        }
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), recipeUrlProxyPlugin()],
  base: process.env.GITHUB_PAGES === 'true' ? '/baards-recept/' : '/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
