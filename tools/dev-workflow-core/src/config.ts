// Shared dashboard config storage and scan-directory / wiki-directory resolution.
//
// Node-only (fs/os/path), deliberately chokidar-free and server-flag-free so it
// can live on the main barrel (`.`): the CLI consumes it and must never resolve
// the `./live` runtime or bundle server bind flags.
//
// Entry-point contract:
//   - Strict/bootstrapping (`readStoredConfig`, `updateConfig`): used by the
//     dashboard server. `readStoredConfig` creates config.json on ENOENT and
//     throws ConfigReadError on invalid JSON or unreadable files without
//     clobbering.
//   - Lenient/read-only (`resolveScanDirs`, `readDashboardWikiDir`,
//     `resolveWikiDir`): used by CLI commands (`list`, `search`, `wiki-index`)
//     and the TUI. Strictly read-only when config.json is absent, falling back
//     cleanly.
//   - Key-preserving registration (`ensureScanDir`): appends a scan root while
//     preserving unknown keys and existing `~/...` strings verbatim; aborts
//     without clobbering on invalid JSON.

import { readFile, writeFile, mkdir } from 'fs/promises';
import { resolve, join, dirname } from 'path';
import { homedir } from 'os';
import type { DashboardConfig, TerminalConfig, TerminalSetting } from './types.js';

export type TerminalConfigPatch = {
  darwin?: TerminalSetting | null;
  linux?: TerminalSetting | null;
  win32?: TerminalSetting | null;
};

export type DashboardConfigPatch = Omit<Partial<DashboardConfig>, 'terminal'> & {
  terminal?: TerminalConfigPatch;
};

export function getConfigDir(): string {
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'dev-dashboard');
}

export function getConfigPath(): string {
  return join(getConfigDir(), 'config.json');
}

export const CONFIG_DIR = getConfigDir();
export const CONFIG_PATH = getConfigPath();
export const DEFAULT_CONFIG: DashboardConfig = {
  scanDirs: [],
  port: 3141,
  host: '127.0.0.1',
  notifications: false,
  scanDirsConfigured: false,
  terminal: {},
};
export const DEFAULT_PORT = DEFAULT_CONFIG.port;

export class ConfigReadError extends Error {
  constructor(
    message: string,
    public readonly code: 'invalid_json' | 'unreadable',
  ) {
    super(message);
    this.name = 'ConfigReadError';
  }
}

/** Expand a leading `~` / `~/` and resolve to an absolute path. */
export function expandHome(dir: string): string {
  if (dir === '~') return homedir();
  if (dir.startsWith('~/')) return resolve(homedir(), dir.slice(2));
  return resolve(dir);
}

/** Expand a configured wikiDir or fall back to `~/.dev-wiki`. */
export function expandWikiDir(wikiDir?: string | null): string {
  const trimmed = typeof wikiDir === 'string' ? wikiDir.trim() : '';
  return expandHome(trimmed || join(homedir(), '.dev-wiki'));
}

export async function readStoredConfig(
  configPath: string = getConfigPath(),
): Promise<DashboardConfig> {
  let fileConfig: Partial<DashboardConfig> = {};

  try {
    const raw = await readFile(configPath, 'utf-8');
    try {
      fileConfig = JSON.parse(raw);
    } catch {
      throw new ConfigReadError(
        `Config file contains invalid JSON at ${configPath}`,
        'invalid_json',
      );
    }
  } catch (error) {
    if (isMissingFileError(error)) {
      await createDefaultConfig(configPath);
      console.log(`Created config at ${configPath}`);
      return normalizeStoredConfig(fileConfig);
    }

    if (error instanceof ConfigReadError) {
      throw error;
    }

    throw new ConfigReadError(`Could not read config at ${configPath}`, 'unreadable');
  }

  return normalizeStoredConfig(fileConfig);
}

async function createDefaultConfig(configPath: string): Promise<void> {
  try {
    await mkdir(dirname(configPath), { recursive: true });
    await writeFile(configPath, JSON.stringify(DEFAULT_CONFIG, null, 2) + '\n', 'utf-8');
  } catch (err) {
    console.warn(`Warning: could not write config to ${configPath}:`, err);
  }
}

export async function updateConfig(
  patch: DashboardConfigPatch,
  configPath: string = getConfigPath(),
): Promise<DashboardConfig> {
  let existing: Partial<DashboardConfig> = {};
  try {
    const raw = await readFile(configPath, 'utf-8');
    existing = JSON.parse(raw);
  } catch {
    // Start from defaults if file doesn't exist
  }

  const existingNormalized = normalizeStoredConfig(existing);
  let mergedTerminal: TerminalConfig = existingNormalized.terminal;
  if (patch.terminal && typeof patch.terminal === 'object' && !Array.isArray(patch.terminal)) {
    // Merge into existing terminal config per platform so saving on one OS
    // never clobbers another OS's setting. Explicit null/undefined deletes
    // that platform's entry; invalid shapes are dropped by normalizeTerminal.
    mergedTerminal = { ...existingNormalized.terminal };
    for (const platform of ['darwin', 'linux', 'win32'] as const) {
      if (platform in patch.terminal) {
        const value = patch.terminal[platform];
        if (value === undefined || value === null) {
          delete mergedTerminal[platform];
        } else {
          (mergedTerminal as Record<string, unknown>)[platform] = value;
        }
      }
    }
  }

  const updated = normalizeStoredConfig({
    ...DEFAULT_CONFIG,
    ...existing,
    ...patch,
    terminal: mergedTerminal,
  });
  if (patch.scanDirs) {
    updated.scanDirsConfigured = updated.scanDirs.length > 0;
  }

  await mkdir(dirname(configPath), { recursive: true });
  await writeFile(configPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
  return updated;
}

/**
 * Scan dirs to use: an explicit --scan flag, else the dashboard's stored
 * `scanDirs`, else the current working directory. Strictly read-only.
 */
export async function resolveScanDirs(scanFlag: string | null): Promise<string[]> {
  if (scanFlag) return [expandHome(scanFlag)];

  const fromConfig = await readDashboardScanDirs();
  if (fromConfig.length > 0) return fromConfig;

  return [process.cwd()];
}

/** `scanDirs` from the dashboard's config.json, expanded and de-duped; `[]` if absent/invalid. */
async function readDashboardScanDirs(): Promise<string[]> {
  const configPath = getConfigPath();
  let raw: string;
  try {
    raw = await readFile(configPath, 'utf-8');
  } catch {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn(
      `Warning: dashboard config at ${configPath} is invalid JSON; falling back to cwd.`,
    );
    return [];
  }

  if (!parsed || typeof parsed !== 'object') return [];
  const dirs = (parsed as { scanDirs?: unknown }).scanDirs;
  if (!Array.isArray(dirs)) return [];

  const out: string[] = [];
  const seen = new Set<string>();
  for (const dir of normalizeScanDirs(dirs as string[])) {
    const expanded = expandHome(dir);
    if (!expanded || seen.has(expanded)) continue;
    seen.add(expanded);
    out.push(expanded);
  }
  return out;
}

/**
 * Register a project root into the dashboard config's `scanDirs` so a later scan
 * resolves the full configured set regardless of where the command was invoked.
 *
 * A missing config is treated as empty (created below); a hand-edited but
 * invalid-JSON config is left untouched (warn + return, never clobbered); every
 * other key is preserved; and it is idempotent via `expandHome` so `~/x` and its
 * absolute form count as the same root.
 */
export async function ensureScanDir(root: string): Promise<void> {
  const expanded = expandHome(root);
  const configPath = getConfigPath();

  let parsed: Record<string, unknown> = {};
  try {
    const raw = await readFile(configPath, 'utf-8');
    try {
      const json = JSON.parse(raw);
      if (json && typeof json === 'object') parsed = json as Record<string, unknown>;
    } catch {
      console.warn(
        `Warning: dashboard config at ${configPath} is invalid JSON; not registering scan dir.`,
      );
      return;
    }
  } catch {
    // No config yet — start from an empty object and create the file below.
  }

  const existing = Array.isArray(parsed.scanDirs)
    ? (parsed.scanDirs as unknown[]).filter((d): d is string => typeof d === 'string')
    : [];

  // Idempotent: skip when this root is already registered (~ vs absolute equal).
  if (existing.some((d) => expandHome(d.trim()) === expanded)) return;

  const updated = {
    ...parsed,
    scanDirs: [...existing, expanded],
    scanDirsConfigured: true,
  };

  await mkdir(dirname(configPath), { recursive: true });
  await writeFile(configPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
}

/** `wikiDir` from the dashboard's config.json, expanded; `null` if absent/invalid. Read-only. */
export async function readDashboardWikiDir(): Promise<string | null> {
  let raw: string;
  try {
    raw = await readFile(getConfigPath(), 'utf-8');
  } catch {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const wikiDir = (parsed as { wikiDir?: unknown }).wikiDir;
  if (typeof wikiDir !== 'string') return null;
  const trimmed = wikiDir.trim();
  if (!trimmed) return null;
  return expandHome(trimmed);
}

/**
 * Resolve the wiki output directory: an explicit `--out` flag wins, else the
 * dashboard config's `wikiDir` (read-only), else `~/.dev-wiki`.
 */
export async function resolveWikiDir(outFlag: string | null = null): Promise<string> {
  if (outFlag && outFlag.trim()) return expandHome(outFlag.trim());
  const fromConfig = await readDashboardWikiDir();
  if (fromConfig) return fromConfig;
  return expandWikiDir();
}

/** Match a project by exact name or by resolved path. */
export function matchesProject(p: { name: string; path: string }, filter: string): boolean {
  if (p.name === filter) return true;
  return p.path === expandHome(filter);
}

export function normalizeScanDirs(scanDirs: string[] | undefined): string[] {
  if (!Array.isArray(scanDirs)) return [];

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const dir of scanDirs) {
    if (typeof dir !== 'string') continue;
    const trimmed = dir.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    normalized.push(trimmed);
  }

  return normalized;
}

function normalizeStoredConfig(fileConfig: Partial<DashboardConfig>): DashboardConfig {
  const scanDirs = normalizeScanDirs(fileConfig.scanDirs);
  const scanDirsConfigured =
    typeof fileConfig.scanDirsConfigured === 'boolean'
      ? fileConfig.scanDirsConfigured
      : scanDirs.length > 0;

  return {
    scanDirs,
    port: fileConfig.port ?? DEFAULT_CONFIG.port,
    host:
      typeof fileConfig.host === 'string' && fileConfig.host.trim()
        ? fileConfig.host.trim()
        : DEFAULT_CONFIG.host,
    notifications: fileConfig.notifications ?? DEFAULT_CONFIG.notifications,
    scanDirsConfigured,
    terminal: normalizeTerminal(fileConfig.terminal),
    wikiDir: typeof fileConfig.wikiDir === 'string' ? fileConfig.wikiDir : undefined,
  };
}

// Whitelist + per-platform validation for the `terminal` field. Drops anything
// not matching `string | { cmd: string, args: string[] }` per platform key, so
// hand-edited config.json files can't smuggle unexpected shapes through to the
// terminal launcher. Mirrors the silent-drop semantics of normalizeScanDirs.
function normalizeTerminal(raw: unknown): TerminalConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: TerminalConfig = {};
  for (const platform of ['darwin', 'linux', 'win32'] as const) {
    const setting = (raw as Record<string, unknown>)[platform];
    const normalized = normalizeTerminalSetting(setting);
    if (normalized !== null) out[platform] = normalized;
  }
  return out;
}

function normalizeTerminalSetting(raw: unknown): TerminalSetting | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed ? trimmed : null;
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const cmd = typeof obj.cmd === 'string' ? obj.cmd.trim() : '';
    if (!cmd) return null;
    if (!Array.isArray(obj.args)) return null;
    if (!obj.args.every((a) => typeof a === 'string')) return null;
    return { cmd, args: obj.args.slice() };
  }
  return null;
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return !!error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT';
}
