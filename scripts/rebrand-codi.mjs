#!/usr/bin/env node

// Re-applies the "T3 Code" -> "Codi" rename to user-visible copy. Run it after merging upstream.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

const TEXT_FILE =
  /\.(?:[cm]?[jt]sx?|md|mdx|astro|html|ya?ml|json|ndjson|txt|webmanifest|xml|kt|podspec|sh)$/;
// Not renamed: vendored code, evals, native helpers, patches, files that name upstream or old
// installs on purpose (the fork's README, the release and sync skills, installers, app identity),
// tests whose fixtures need the upstream name, and the rename scripts.
const SKIP_PATH =
  /^(?:\.repos|evals|native|patches|\.agents\/skills\/codi-(?:desktop-release|upstream-(?:merge|sync)))\/|^README\.md$|(?:^|\/)(?:pnpm-lock\.yaml|tweets\.ts|install\.(?:sh|ps1)|installer\.nsh|rebrand-codi(?:\.test)?\.mjs|resolve-rebrand-conflicts\.mjs|upstream-sync\.yml|paletteSearch\.test\.ts|speech\.test\.ts|SpeechService\.test\.ts|t3McpToolPresentation\.test\.ts|DesktopAppIdentity\.ts|DesktopUserData(?:\.test)?\.ts|DesktopLegacyLocalStorage(?:\.test)?\.ts)$/;
// The retired Alpha name that old installs keep (also as a regex), the runtime name without
// parentheses that DesktopAppIdentity.ts keeps, a launcher path whose space is the fixture, the
// marker old launchers carry, the client name sent to providers, and GT translator context, which
// is part of a catalog key. Beta, Dev and Nightly are current product names and must be renamed.
const SKIP_LINE =
  /\bcontext(?:: |=)"[^"]*T3 Code|T3 Code \(Alpha\)|T3 Code \\\(|T3 Code Beta\b|\/opt\/T3 Code\/|Written by T3 Code|CODEX_CLIENT_NAME|requireOriginator|clientInfo/;

// A recorded transcript keeps its text, except the runtime_info prompt and agent-sender prefix a
// replay expects the server to send: that is built from the renamed source, so a recording that carries it must match.
const EXPECTED_PROMPT = '{"type":"expect_outbound"';
const RUNTIME_INFO_TEXT =
  /running in T3 Code through|in T3 Code's files viewer|\[T3 Code: the agent in/g;
const renameLine = (file, line) => {
  if (SKIP_LINE.test(line)) return line;
  if (!file.endsWith(".ndjson")) return line.replaceAll(/T3(?: |%20)Code/g, "Codi");
  return line.startsWith(EXPECTED_PROMPT)
    ? line.replaceAll(RUNTIME_INFO_TEXT, (text) => text.replace("T3 Code", "Codi"))
    : line;
};

export const isRenamed = (file) => TEXT_FILE.test(file) && !SKIP_PATH.test(file);

export const renameText = (file, source) =>
  /T3(?: |%20)Code/.test(source)
    ? source
        .split("\n")
        .map((line) => renameLine(file, line))
        .join("\n")
    : source;

if (import.meta.main) {
  const files = NodeChildProcess.execFileSync("git", ["ls-files", "-z"], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  })
    .split("\0")
    .filter(isRenamed);

  let changed = 0;
  for (const file of files) {
    const source = NodeFS.readFileSync(file, "utf8");
    const next = renameText(file, source);
    if (next === source) continue;
    NodeFS.writeFileSync(file, next);
    changed++;
  }
  console.log(`Renamed T3 Code to Codi in ${changed} files.`);
}
