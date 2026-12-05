import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { LOCALES, resolveLocale, translate } from "./index";

const dir = new URL("../../locales/", import.meta.url);

test("every target language has a message file", () => {
  const files = readdirSync(dir).map((f) => f.replace(/\.json$/, "")).sort();
  assert.deepEqual(files, [...LOCALES].sort());
  assert.equal(LOCALES.length, 29); // English plus the 28 targets
});

test("locale files only use keys that exist in en.json", () => {
  const en = JSON.parse(readFileSync(new URL("en.json", dir), "utf8"));
  for (const l of LOCALES) {
    const messages = JSON.parse(readFileSync(new URL(`${l}.json`, dir), "utf8"));
    for (const key of Object.keys(messages)) assert.ok(key in en, `${l}: unknown key ${key}`);
  }
});

test("translations keep the English placeholders", () => {
  const en = JSON.parse(readFileSync(new URL("en.json", dir), "utf8"));
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const l of LOCALES) {
    const messages = JSON.parse(readFileSync(new URL(`${l}.json`, dir), "utf8"));
    for (const [key, text] of Object.entries<string>(messages)) {
      if (key in en) assert.deepEqual(placeholders(text), placeholders(en[key]), `${l}: ${key} placeholders`);
    }
  }
});

test("resolveLocale maps browser languages and falls back to English", () => {
  assert.equal(resolveLocale(["de-AT", "en"]), "de");
  assert.equal(resolveLocale(["pt-PT"]), "pt-BR");
  assert.equal(resolveLocale(["zh-TW"]), "zh-Hant");
  assert.equal(resolveLocale(["zh-CN"]), "zh-Hans");
  assert.equal(resolveLocale(["zh"]), "zh-Hans");
  assert.equal(resolveLocale(["no"]), "nb");
  assert.equal(resolveLocale(["xx", "fr-CA"]), "fr");
  assert.equal(resolveLocale(["xx"]), "en");
  assert.equal(resolveLocale([]), "en");
});

test("translate interpolates and falls back to English", () => {
  assert.equal(translate({}, { a: "Hi {name}" }, "a", { name: "Sam" }), "Hi Sam");
  assert.equal(translate({}, {}, "missing"), "missing");
});
