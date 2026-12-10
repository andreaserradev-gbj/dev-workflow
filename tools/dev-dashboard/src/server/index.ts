import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { generateWiki } from 'dev-workflow-core';
import { createLivePortfolio, loadConfig, parseCliArgs } from 'dev-workflow-core/live';
import { createTerminalCache, registerApiRoutes } from './api.js';
import { createWsBroadcaster } from './ws.js';

// Works in both ESM (dev/tsc build) and CJS (esbuild bundle)
const __dirname = import.meta.url
  ? dirname(fileURLToPath(import.meta.url))
  : dirname(process.argv[1]);

async function main(): Promise<void> {
  const cliOverrides = parseCliArgs(process.argv.slice(2));
  const config = await loadConfig(cliOverrides);

  const app = Fastify({ logger: false });
  const terminalCache = createTerminalCache(config.terminal);

  // Live portfolio — owns initial scan, sorted state, .dev/ watching,
  // config.json watching, and the 5-minute sleep/wake diffing rescan.
  const portfolio = await createLivePortfolio(config.scanDirs, {
    watchConfig: true,
    cliOverrides,
    onError: (err, context) => {
      console.error(`Portfolio ${context} error:`, err);
    },
  });

  // Wiki regeneration helper (debounced for watcher bursts)
  let wikiTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleWikiRegen(): void {
    if (!config.wikiDir) return;
    if (wikiTimer) clearTimeout(wikiTimer);
    const wikiDir = config.wikiDir;
    wikiTimer = setTimeout(async () => {
      try {
        await generateWiki(portfolio.getProjects(), wikiDir);
      } catch (err) {
        console.error('Wiki generation failed:', err);
      }
    }, 500);
  }

  // Initial wiki generation (with README + Obsidian stub)
  if (config.wikiDir) {
    try {
      await generateWiki(portfolio.getProjects(), config.wikiDir, {
        includeReadme: true,
        initObsidian: true,
      });
    } catch (err) {
      console.error('Initial wiki generation failed:', err);
    }
  }

  // Mount API routes
  registerApiRoutes(app, portfolio, terminalCache);

  // Serve static frontend (production build)
  const clientDir = resolve(__dirname, '../client');
  try {
    await app.register(fastifyStatic, {
      root: clientDir,
      prefix: '/',
      wildcard: false,
    });

    // SPA fallback — serve index.html for non-API routes
    app.setNotFoundHandler(async (request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.status(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  } catch {
    // dist/client/ may not exist in dev mode — Vite handles frontend
  }

  // Start server — bind to loopback by default; LAN exposure is opt-in
  // (--lan / --host / DEV_DASHBOARD_HOST). See server-config.ts for precedence.
  await app.listen({ port: config.port, host: config.host });

  const exposedToLan = config.host === '0.0.0.0' || config.host === '::';
  if (exposedToLan) {
    console.warn(
      `dev-dashboard bound to ${config.host}:${config.port} — exposed on ALL network interfaces (LAN-accessible).`,
    );
  } else {
    console.log(`dev-dashboard bound to ${config.host}:${config.port} (localhost only).`);
  }

  // WebSocket broadcaster — attach to the running HTTP server
  const broadcaster = createWsBroadcaster(app.server, portfolio);

  // Subscribe to live portfolio events for WS broadcast + wiki regeneration
  portfolio.subscribe((event) => {
    if (event.type === 'full_refresh') {
      broadcaster.broadcast({ type: 'full_refresh', data: { projects: event.projects } });
      if (event.reason === 'config_reload') {
        console.log(
          `Config changed — reloaded: ${portfolio.projectCount} projects with ${portfolio.featureCount} features`,
        );
        if (config.wikiDir) {
          void generateWiki(event.projects, config.wikiDir).catch((err) => {
            console.error('Wiki generation failed after config reload:', err);
          });
        }
      } else {
        scheduleWikiRegen();
        if (event.reason === 'periodic_rescan') {
          console.log(
            `Periodic rescan picked up changes: ${portfolio.projectCount} projects with ${portfolio.featureCount} features`,
          );
        }
      }
      return;
    }

    broadcaster.broadcast(event);
    scheduleWikiRegen();
  });

  console.log(
    `dev-dashboard running at http://localhost:${config.port} — scanning ${config.scanDirs.length} directories`,
  );
  console.log(`Found ${portfolio.projectCount} projects with ${portfolio.featureCount} features`);
}

main().catch((err) => {
  console.error('Failed to start dev-dashboard:', err);
  process.exit(1);
});
