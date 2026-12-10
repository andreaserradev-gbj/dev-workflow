import { access } from 'fs/promises';
import type { CliOverrides, DashboardConfig } from './types.js';
import {
  expandHome,
  expandWikiDir,
  getConfigPath,
  normalizeScanDirs,
  readStoredConfig,
} from './config.js';

// Re-surface CliOverrides here alongside parseCliArgs/loadConfig so live
// importers resolve server CLI config helpers from one place.
export type { CliOverrides } from './types.js';

export async function validateScanDirs(dirs: string[]): Promise<void> {
  for (const dir of dirs) {
    try {
      await access(dir);
    } catch {
      console.warn(`Warning: scan directory does not exist: ${dir}`);
    }
  }
}

export async function loadConfig(
  overrides: CliOverrides = {},
  configPath: string = getConfigPath(),
): Promise<DashboardConfig> {
  const storedConfig = await readStoredConfig(configPath);
  const scanDirs = normalizeScanDirs(overrides.scan ?? storedConfig.scanDirs).map(expandHome);

  // Host precedence: CLI flag > DEV_DASHBOARD_HOST env > stored config > default.
  const envHost = process.env.DEV_DASHBOARD_HOST?.trim();

  const config: DashboardConfig = {
    scanDirs,
    port: overrides.port ?? storedConfig.port,
    host: overrides.host ?? (envHost || storedConfig.host),
    notifications: storedConfig.notifications,
    scanDirsConfigured: overrides.scan ? scanDirs.length > 0 : storedConfig.scanDirsConfigured,
    terminal: storedConfig.terminal,
    wikiDir: expandWikiDir(storedConfig.wikiDir),
  };

  await validateScanDirs(config.scanDirs);
  return config;
}

export function parseCliArgs(args: string[]): CliOverrides {
  const overrides: CliOverrides = {};
  let i = 0;

  while (i < args.length) {
    if (args[i] === '--scan') {
      overrides.scan = [];
      i++;
      // Collect all following non-flag arguments as scan dirs
      while (i < args.length && !args[i].startsWith('--')) {
        overrides.scan.push(args[i]);
        i++;
      }
    } else if (args[i] === '--port') {
      i++;
      if (i < args.length) {
        const port = parseInt(args[i], 10);
        if (!isNaN(port)) overrides.port = port;
        i++;
      }
    } else if (args[i] === '--host') {
      i++;
      if (i < args.length) {
        overrides.host = args[i].trim();
        i++;
      }
    } else if (args[i] === '--lan') {
      // Convenience alias for binding all interfaces (LAN-accessible).
      overrides.host = '0.0.0.0';
      i++;
    } else {
      i++;
    }
  }

  return overrides;
}
