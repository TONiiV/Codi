import { ProviderDriverKind, ProviderInstanceId, type ModelSelection } from "@t3tools/contracts";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { UsageLimitModelOrder } from "./UsageLimitModelOrder";

it("adds a model from a second provider, changes priority and removes it", async () => {
  const entries = deriveProviderInstanceEntries(
    ["codex", "claudeAgent"].map((id) => ({
      instanceId: ProviderInstanceId.make(id),
      driver: ProviderDriverKind.make(id),
      displayName: id,
      enabled: true,
      installed: true,
      version: null,
      status: "ready" as const,
      auth: { status: "authenticated" as const },
      checkedAt: "2026-01-01T00:00:00Z",
      slashCommands: [],
      skills: [],
      models: [{ slug: id + "-model", name: id + " model", isCustom: false, capabilities: null }],
    })),
  );
  const first = { instanceId: entries[0]!.instanceId, model: entries[0]!.models[0]!.slug };
  const picker = {
    environmentId: null,
    instanceEntries: entries,
    modelOptionsByInstance: new Map(entries.map((entry) => [entry.instanceId, entry.models])),
  };
  function Editor() {
    const [order, onChange] = useState<readonly ModelSelection[]>([first]);
    return (
      <UsageLimitModelOrder order={order} onChange={onChange} selection={first} picker={picker} />
    );
  }
  await using screen = await render(<Editor />);
  await screen.getByRole("button", { name: "Add model" }).click();
  await page.getByRole("button", { name: "claudeAgent", exact: true }).click();
  await page.getByRole("option", { name: /claudeAgent model/ }).click();
  await screen.getByRole("button", { name: "Move claudeAgent-model up" }).click();
  await expect.element(screen.getByText("1. claudeAgent · claudeAgent-model")).toBeVisible();
  await screen.getByRole("button", { name: "Remove claudeAgent-model" }).click();
  await expect.element(screen.getByText("1. codex · codex-model")).toBeVisible();
});
