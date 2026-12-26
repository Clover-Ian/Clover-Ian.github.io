#!/usr/bin/env node
/**
 * Refresh downloads/manifest.json from the apps' GitHub Releases.
 *
 * The website reads this manifest first, so downloads do not depend on the
 * browser's anonymous GitHub API quota. In GitHub Actions, GITHUB_TOKEN gives
 * the job a much larger quota and lets this run every 15 minutes.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const manifestURL = new URL('../downloads/manifest.json', import.meta.url);
const apiRoot = process.env.GITHUB_API_ROOT || 'https://api.github.com';
const token = process.env.GITHUB_TOKEN || '';

function versionParts(tag) {
  return String(tag || '')
    .replace(/^v/i, '')
    .replace(/\.dmg$/i, '')
    .split(/[.\-]/)
    .map((part) => parseInt(part, 10) || 0);
}

/** Same ordering as download.js: newest version first. */
export function sortReleases(list) {
  return list.slice().sort((a, b) => {
    const x = versionParts(a.tag);
    const y = versionParts(b.tag);
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      const d = (y[i] ?? 0) - (x[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
}

function itemsFromReleases(releases) {
  const items = [];
  for (const release of releases) {
    if (!release || release.draft) continue;
    const asset = (release.assets || []).find(
      (item) => typeof item.name === 'string' && item.name.toLowerCase().endsWith('.dmg'),
    );
    if (!asset || !release.tag_name || !asset.browser_download_url) continue;
    items.push({
      tag: release.tag_name,
      file: asset.name,
      size: asset.size ?? 0,
      url: asset.browser_download_url,
    });
  }
  return sortReleases(items);
}

async function fetchReleases(repo) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'iys-download-sync',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${apiRoot}/repos/${repo}/releases?per_page=100`, { headers });
  if (!res.ok) {
    throw new Error(`GitHub Releases ${repo}: HTTP ${res.status}`);
  }
  const releases = await res.json();
  if (!Array.isArray(releases)) throw new Error(`GitHub Releases ${repo}: bad response`);
  return releases;
}

/**
 * Returns the next manifest. Existing entries are kept as a fallback for old
 * tags, while anything returned by GitHub wins for the same tag.
 */
export async function buildManifest(current, releaseLoader) {
  const next = structuredClone(current);
  for (const [app, config] of Object.entries(next.apps)) {
    if (!config || !config.repo) continue;
    const fresh = itemsFromReleases(await releaseLoader(config.repo));
    if (!fresh.length) {
      console.warn(`[downloads] ${app}: no release with a DMG asset; keeping its old list`);
      continue;
    }
    const byTag = new Map((config.releases || []).map((item) => [item.tag, item]));
    for (const item of fresh) byTag.set(item.tag, item);
    config.releases = sortReleases([...byTag.values()]);
    console.log(`[downloads] ${app}: ${fresh.length} release(s), latest ${config.releases[0].tag}`);
  }
  return next;
}

async function main() {
  const current = JSON.parse(await readFile(manifestURL, 'utf8'));
  const next = await buildManifest(current, fetchReleases);
  const before = `${JSON.stringify(current, null, 2)}\n`;
  const after = `${JSON.stringify(next, null, 2)}\n`;
  if (before === after) {
    console.log('[downloads] manifest is already up to date.');
    return;
  }
  await writeFile(manifestURL, after);
  console.log('[downloads] manifest updated.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('[downloads] sync failed:', error.message);
    process.exitCode = 1;
  });
}
