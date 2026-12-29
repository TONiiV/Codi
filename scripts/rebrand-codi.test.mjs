import { expect, it } from "vite-plus/test";

import { isRenamed, renameText } from "./rebrand-codi.mjs";

it("renames visible copy without changing GT catalog contexts or sync instructions", () => {
  const file = "apps/web/src/components/Settings.tsx";
  const contexts = [
    'context="Settings for T3 Code"',
    'context: "Action in T3 Code"',
    '$context: "The T3 Code server"',
  ];
  const source = [...contexts, "<T>Open T3 Code</T>"].join("\n");
  expect(renameText(file, source)).toBe([...contexts, "<T>Open Codi</T>"].join("\n"));
  const identityTest = "apps/desktop/src/app/DesktopAppIdentity.test.ts";
  const kept = [
    'calls.setName[0], "T3 Code Beta"',
    String.raw`/T3 Code \((Alpha|Dev)\)/.test(path)`,
  ];
  expect(isRenamed(identityTest)).toBe(true);
  expect(renameText(identityTest, [...kept, '"T3 Code (Beta)"'].join("\n"))).toBe(
    [...kept, '"Codi (Beta)"'].join("\n"),
  );
  expect(isRenamed(".agents/skills/codi-upstream-merge/SKILL.md")).toBe(false);
  expect(isRenamed(".agents/skills/codi-upstream-sync/SKILL.md")).toBe(false);
  expect(isRenamed("scripts/rebrand-codi.test.mjs")).toBe(false);
});
