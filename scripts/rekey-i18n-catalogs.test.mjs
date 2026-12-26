import { expect, it } from "vite-plus/test";

import { rekeyCatalog } from "./rekey-i18n-catalogs.mjs";

it("moves locale entries under upstream's old keys to the renamed keys", () => {
  const english = {
    old1: "Update T3 Code",
    old2: ["T3 Code on ", ["host"]],
    new1: "Update Codi",
    new2: ["Codi on ", ["host"]],
    same: "Close",
  };
  const generated = { new1: "Update Codi", new2: ["Codi on ", ["host"]], same: "Close" };
  const locale = {
    old1: "Codi aktualisieren",
    old2: ["Alt ", ["host"]],
    new2: ["Codi auf ", ["host"]],
    same: "Schließen",
    unknown: "?",
  };
  expect(rekeyCatalog(locale, english, generated)).toEqual({
    catalog: {
      new1: "Codi aktualisieren",
      new2: ["Codi auf ", ["host"]],
      same: "Schließen",
      unknown: "?",
    },
    moved: 2,
  });
});

it("moves the same text under several contexts only when its translations agree", () => {
  const english = { oldA: "Your year in T3 Code.", oldB: "Your year in T3 Code." };
  const generated = { newA: "Your year in Codi.", newB: "Your year in Codi." };
  expect(rekeyCatalog({ oldA: "Dein Jahr", oldB: "Dein Jahr" }, english, generated)).toEqual({
    catalog: { newA: "Dein Jahr", newB: "Dein Jahr" },
    moved: 2,
  });
  const differing = { oldA: "Dein Jahr", oldB: "Jahr" };
  expect(rekeyCatalog(differing, english, generated)).toEqual({ catalog: differing, moved: 0 });
});
