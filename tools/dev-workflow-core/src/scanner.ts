import fg from 'fast-glob';
import { readdir } from 'fs/promises';
import { basename, dirname, resolve } from 'path';
import { parseFeature } from './parser.js';
import type { Project } from './types.js';
import { STATUS_ORDER } from './types.js';

export interface ScanOptions {
  maxDepth?: number;
}

const DEFAULT_MAX_DEPTH = 3;

export async function scanProjects(
  scanDirs: string[],
  options: ScanOptions = {},
): Promise<Project[]> {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const projectMap = new Map<string, Project>();

  for (const scanDir of scanDirs) {
    // Build glob pattern to find .dev directories
    // We need to find directories named ".dev" at various depths
    const devPatterns = buildGlobPatterns(maxDepth, '.dev');

    let devDirs: string[];
    try {
      devDirs = await fg(devPatterns, {
        cwd: scanDir,
        onlyDirectories: true,
        absolute: true,
        dot: true,
        ignore: ['**/node_modules/**', '**/.dev-archive/**'],
      });
    } catch {
      // scanDir doesn't exist or isn't accessible
      continue;
    }

    for (const devDir of devDirs) {
      // devDir is an absolute path to a .dev/ directory
      const projectDir = dirname(devDir);
      const featureDirs = await readSubdirNames(devDir);
      if (featureDirs.length === 0) continue;

      const project = getOrCreateProject(projectMap, projectDir);
      for (const featureName of featureDirs) {
        const featurePath = resolve(devDir, featureName);
        const feature = await parseFeature(featurePath, featureName);
        project.features.push(feature);
      }

      projectMap.set(projectDir, project);
    }

    // Scan .dev-archive directories for archived features
    const archivePatterns = buildGlobPatterns(maxDepth, '.dev-archive');

    let archiveDirs: string[];
    try {
      archiveDirs = await fg(archivePatterns, {
        cwd: scanDir,
        onlyDirectories: true,
        absolute: true,
        dot: true,
        ignore: ['**/node_modules/**'],
      });
    } catch {
      continue;
    }

    for (const archiveDir of archiveDirs) {
      const projectDir = dirname(archiveDir);
      const featureDirs = await readSubdirNames(archiveDir);
      if (featureDirs.length === 0) continue;

      const project = getOrCreateProject(projectMap, projectDir);

      // Collect active feature names so we can skip collisions
      const activeNames = new Set(project.features.map((f) => f.name));

      for (const featureName of featureDirs) {
        // Active takes precedence over archived
        if (activeNames.has(featureName)) continue;

        const featurePath = resolve(archiveDir, featureName);
        const feature = await parseFeature(featurePath, featureName);
        feature.status = 'archived';
        project.features.push(feature);
      }

      projectMap.set(projectDir, project);
    }
  }

  return Array.from(projectMap.values());
}

/** Names of immediate subdirectories of `dir`; `[]` if the directory is missing or unreadable. */
async function readSubdirNames(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

/** Existing project for `projectDir`, or a fresh one keyed off its basename. */
function getOrCreateProject(projectMap: Map<string, Project>, projectDir: string): Project {
  const existing = projectMap.get(projectDir);
  return existing ?? { name: basename(projectDir), path: projectDir, features: [] };
}

export function buildGlobPatterns(maxDepth: number, dirName: string = '.dev'): string[] {
  const patterns: string[] = [];
  // dirName at depth 1 (direct child), depth 2, etc.
  // depth 1: .dev
  // depth 2: */.dev
  // depth 3: */*/.dev
  for (let d = 0; d < maxDepth; d++) {
    const prefix = d === 0 ? '' : new Array(d).fill('*').join('/') + '/';
    patterns.push(prefix + dirName);
  }
  return patterns;
}

/**
 * Sort features by status priority (alphabetical name tie-breaker), then
 * projects by most recently active checkpoint (alphabetical name tie-breaker).
 * Pure function — returns new arrays without mutating input.
 */
export function sortProjects(projects: Project[]): Project[] {
  return projects
    .map((p) => ({
      ...p,
      features: [...p.features].sort((a, b) => {
        const statusDelta = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99);
        if (statusDelta !== 0) return statusDelta;
        return a.name.localeCompare(b.name);
      }),
    }))
    .sort((a, b) => {
      const aDate = latestCheckpointMs(a);
      const bDate = latestCheckpointMs(b);
      if (aDate !== bDate) return bDate - aDate;
      return a.name.localeCompare(b.name);
    });
}

function latestCheckpointMs(project: Project): number {
  let max = 0;
  for (const f of project.features) {
    if (!f.lastCheckpoint) continue;
    const t = new Date(f.lastCheckpoint).getTime();
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}
