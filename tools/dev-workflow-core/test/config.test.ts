import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'fs/promises';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { homedir, tmpdir } from 'os';
import {
  ConfigReadError,
  DEFAULT_CONFIG,
  expandWikiDir,
  readStoredConfig,
  resolveWikiDir,
  updateConfig,
} from '../src/config.js';
import { loadConfig, parseCliArgs } from '../src/server-config.js';

describe('host / bind configuration', () => {
  let tmpDir: string;
  let configPath: string;
  const savedEnv = process.env.DEV_DASHBOARD_HOST;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'config-host-'));
    configPath = join(tmpDir, 'config.json');
    delete process.env.DEV_DASHBOARD_HOST;
  });

  afterEach(async () => {
    if (savedEnv === undefined) delete process.env.DEV_DASHBOARD_HOST;
    else process.env.DEV_DASHBOARD_HOST = savedEnv;
    await rm(tmpDir, { recursive: true, force: true });
  });

  async function writeStoredHost(host: string): Promise<void> {
    await writeFile(configPath, JSON.stringify({ scanDirs: [], port: 3141, host }) + '\n', 'utf-8');
  }

  it('defaults to loopback (127.0.0.1)', () => {
    expect(DEFAULT_CONFIG.host).toBe('127.0.0.1');
  });

  it('loadConfig defaults to loopback when nothing is configured', async () => {
    const config = await loadConfig({}, configPath);
    expect(config.host).toBe('127.0.0.1');
  });

  it('--lan opts into binding all interfaces', () => {
    expect(parseCliArgs(['--lan']).host).toBe('0.0.0.0');
  });

  it('--host sets an explicit bind address', () => {
    expect(parseCliArgs(['--host', '0.0.0.0']).host).toBe('0.0.0.0');
    expect(parseCliArgs(['--host', '192.168.1.10']).host).toBe('192.168.1.10');
  });

  it('--lan opt-in flows through loadConfig to 0.0.0.0', async () => {
    const config = await loadConfig({ host: '0.0.0.0' }, configPath);
    expect(config.host).toBe('0.0.0.0');
  });

  it('honors a stored host from config.json', async () => {
    await writeStoredHost('0.0.0.0');
    const config = await loadConfig({}, configPath);
    expect(config.host).toBe('0.0.0.0');
  });

  it('DEV_DASHBOARD_HOST env opts in, overriding stored default', async () => {
    process.env.DEV_DASHBOARD_HOST = '0.0.0.0';
    const config = await loadConfig({}, configPath);
    expect(config.host).toBe('0.0.0.0');
  });

  it('CLI host takes precedence over env and stored', async () => {
    await writeStoredHost('10.0.0.9');
    process.env.DEV_DASHBOARD_HOST = '0.0.0.0';
    const config = await loadConfig({ host: '192.168.0.5' }, configPath);
    expect(config.host).toBe('192.168.0.5');
  });

  it('ignores a blank env value and falls back to the stored/default host', async () => {
    process.env.DEV_DASHBOARD_HOST = '   ';
    const config = await loadConfig({}, configPath);
    expect(config.host).toBe('127.0.0.1');
  });
});

describe('readStoredConfig', () => {
  let tmpDir: string;
  let configPath: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'config-read-'));
    configPath = join(tmpDir, 'nested', 'config.json');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('creates default config on ENOENT', async () => {
    const config = await readStoredConfig(configPath);
    expect(config).toEqual(DEFAULT_CONFIG);
    expect(existsSync(configPath)).toBe(true);
    expect(JSON.parse(await readFile(configPath, 'utf-8'))).toEqual(DEFAULT_CONFIG);
  });

  it('throws ConfigReadError(invalid_json) without clobbering the file', async () => {
    await mkdir(join(tmpDir, 'nested'), { recursive: true });
    await writeFile(configPath, '{ broken json', 'utf-8');

    await expect(readStoredConfig(configPath)).rejects.toMatchObject({
      name: 'ConfigReadError',
      code: 'invalid_json',
    });
    expect(await readFile(configPath, 'utf-8')).toBe('{ broken json');
  });

  it('throws ConfigReadError(unreadable) when path cannot be read as a file', async () => {
    // A directory at configPath produces EISDIR across platforms/UIDs.
    await mkdir(configPath, { recursive: true });

    try {
      await readStoredConfig(configPath);
      expect.unreachable('expected ConfigReadError');
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigReadError);
      expect((err as ConfigReadError).code).toBe('unreadable');
    }
  });
});

describe('updateConfig terminal patching', () => {
  let tmpDir: string;
  let configPath: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'config-update-'));
    configPath = join(tmpDir, 'config.json');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('merges per-platform terminal settings without clobbering other platforms', async () => {
    const first = await updateConfig({ terminal: { darwin: 'wezterm' } }, configPath);
    expect(first.terminal).toEqual({ darwin: 'wezterm' });

    const second = await updateConfig({ terminal: { linux: 'gnome-terminal' } }, configPath);
    expect(second.terminal).toEqual({
      darwin: 'wezterm',
      linux: 'gnome-terminal',
    });
  });

  it('deletes a platform entry when patched with null while preserving others', async () => {
    await updateConfig(
      {
        terminal: {
          darwin: 'wezterm',
          linux: { cmd: 'kitty', args: ['--directory', '{{cwd}}'] },
        },
      },
      configPath,
    );

    const updated = await updateConfig({ terminal: { darwin: null } }, configPath);
    expect(updated.terminal).toEqual({
      linux: { cmd: 'kitty', args: ['--directory', '{{cwd}}'] },
    });
    expect(updated.terminal.darwin).toBeUndefined();
  });

  it('drops invalid terminal shapes silently when patching', async () => {
    await updateConfig({ terminal: { darwin: 'wezterm', linux: 'kitty' } }, configPath);

    const updated = await updateConfig(
      {
        terminal: {
          darwin: { cmd: 'wezterm' } as unknown as string,
          win32: 'wt',
        },
      },
      configPath,
    );
    expect(updated.terminal).toEqual({
      linux: 'kitty',
      win32: 'wt',
    });
  });
});

describe('expandWikiDir & resolveWikiDir', () => {
  let xdgDir: string;
  let origXdg: string | undefined;

  beforeEach(async () => {
    origXdg = process.env.XDG_CONFIG_HOME;
    xdgDir = await mkdtemp(join(tmpdir(), 'config-wiki-xdg-'));
    process.env.XDG_CONFIG_HOME = xdgDir;
  });

  afterEach(async () => {
    if (origXdg === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = origXdg;
    await rm(xdgDir, { recursive: true, force: true });
  });

  it('expandWikiDir defaults to ~/.dev-wiki for undefined, null, or blank strings', () => {
    const expected = join(homedir(), '.dev-wiki');
    expect(expandWikiDir()).toBe(expected);
    expect(expandWikiDir(null)).toBe(expected);
    expect(expandWikiDir('   ')).toBe(expected);
  });

  it('expandWikiDir expands leading ~ and trims whitespace', () => {
    expect(expandWikiDir('  ~/custom-wiki  ')).toBe(resolve(homedir(), 'custom-wiki'));
    expect(expandWikiDir('/tmp/my-wiki')).toBe(resolve('/tmp/my-wiki'));
  });

  it('resolveWikiDir prefers explicit --out over config and default', async () => {
    await mkdir(join(xdgDir, 'dev-dashboard'), { recursive: true });
    await writeFile(
      join(xdgDir, 'dev-dashboard', 'config.json'),
      JSON.stringify({ wikiDir: '~/from-config' }),
      'utf-8',
    );

    await expect(resolveWikiDir('~/from-flag')).resolves.toBe(resolve(homedir(), 'from-flag'));
  });

  it('resolveWikiDir uses stored wikiDir when --out is null', async () => {
    await mkdir(join(xdgDir, 'dev-dashboard'), { recursive: true });
    await writeFile(
      join(xdgDir, 'dev-dashboard', 'config.json'),
      JSON.stringify({ wikiDir: '~/from-config' }),
      'utf-8',
    );

    await expect(resolveWikiDir(null)).resolves.toBe(resolve(homedir(), 'from-config'));
  });

  it('resolveWikiDir falls back to ~/.dev-wiki without creating config.json', async () => {
    const resolved = await resolveWikiDir(null);
    expect(resolved).toBe(join(homedir(), '.dev-wiki'));
    expect(existsSync(join(xdgDir, 'dev-dashboard', 'config.json'))).toBe(false);
  });
});
