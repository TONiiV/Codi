#!/usr/bin/env node

// GT catalogs key each string by a hash of its source text, so the Codi rename leaves en.json and
// every locale catalog under the old keys. Run after rebrand-codi.mjs: it moves each stale entry
// to the key `gt generate` now gives the same (already renamed) English text. Old keys also come
// from upstream's en.json: a merge can bring them back in one locale while en.json is current.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { renameText } from "./rebrand-codi.mjs";

// Same commands as scripts/i18n-check.ts.
const APPS = ["apps/web", "apps/mobile", "apps/desktop"];

const root = NodePath.resolve(import.meta.dirname, "..");
const readJson = (file) => JSON.parse(NodeFS.readFileSync(file, "utf8"));
// The formatter may rewrap JSX after the rename shortens a line, which splits `<T>` text
// differently, so entries compare by their text with whitespace collapsed.
const textOf = (value) =>
  (Array.isArray(value)
    ? value.map((part) => (typeof part === "string" ? part : JSON.stringify(part))).join("")
    : JSON.stringify(value)
  ).replaceAll(/\s+/g, " ");

// english: each known key's English text, old and new. An old entry whose new key the catalog
// already has is dropped, since the new entry is the fork's own.
export function rekeyCatalog(catalog, english, generated) {
  // Text that appears under several keys (same words, different context) is left alone.
  const keyByText = new Map();
  for (const [key, text] of Object.entries(generated)) {
    const id = textOf(text);
    keyByText.set(id, keyByText.has(id) ? null : key);
  }
  let moved = 0;
  const entries = Object.entries(catalog).flatMap(([key, value]) => {
    if (Object.hasOwn(generated, key) || !Object.hasOwn(english, key)) return [[key, value]];
    const next = keyByText.get(renameText("en.json", textOf(english[key])));
    if (!next) return [[key, value]];
    moved++;
    return Object.hasOwn(catalog, next) ? [] : [[next, value]];
  });
  return { catalog: Object.fromEntries(entries), moved };
}

function upstreamEnglish(sourcePath) {
  const shown = NodeChildProcess.spawnSync(
    "git",
    ["show", `upstream/main:${NodePath.relative(root, sourcePath).replaceAll("\\", "/")}`],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  if (shown.status === 0) return JSON.parse(shown.stdout);
  console.warn(`No upstream/main catalog for ${sourcePath}; using only the committed en.json.`);
  return {};
}

if (import.meta.main) {
  for (const app of APPS) {
    const appDir = NodePath.join(root, app);
    const configPath = NodePath.join(appDir, "gt.config.json");
    if (!NodeFS.existsSync(configPath)) continue;
    const config = readJson(configPath);
    const catalogDir = NodePath.join(appDir, NodePath.dirname(config.files.gt.output));
    const sourcePath = NodePath.join(catalogDir, `${config.defaultLocale}.json`);
    const source = readJson(sourcePath);

    const tmp = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "i18n-rekey-"));
    let generated;
    try {
      const tmpConfig = NodePath.join(tmp, "gt.config.json");
      NodeFS.writeFileSync(
        tmpConfig,
        JSON.stringify({
          ...config,
          locales: [],
          files: { gt: { output: `${tmp}/[locale].json` } },
        }),
      );
      NodeChildProcess.execFileSync(
        process.execPath,
        ["node_modules/gt/bin/main.js", "generate", "--config", tmpConfig],
        {
          cwd: appDir,
          stdio: ["ignore", "ignore", "inherit"],
        },
      );
      generated = readJson(NodePath.join(tmp, `${config.defaultLocale}.json`));
    } finally {
      NodeFS.rmSync(tmp, { recursive: true, force: true });
    }

    const english = { ...upstreamEnglish(sourcePath), ...source };
    let total = 0;
    for (const locale of [config.defaultLocale, ...config.locales]) {
      const file = NodePath.join(catalogDir, `${locale}.json`);
      const { catalog, moved } = rekeyCatalog(readJson(file), english, generated);
      if (moved === 0) continue;
      total += moved;
      if (locale === config.defaultLocale) {
        for (const key of Object.keys(catalog)) catalog[key] = generated[key] ?? catalog[key];
      }
      NodeFS.writeFileSync(file, `${JSON.stringify(catalog, null, 2)}\n`);
    }
    if (total > 0) console.log(`${app}: moved ${total} renamed entries to their new catalog keys.`);
  }
}
