import test from "node:test";
import assert from "node:assert/strict";
import { itemHref, pageHref, readLocation } from "./src/lib/routes.ts";

const read = (hash, pathname = "/") => readLocation({ hash, pathname });

test("a board tile, a filmstrip step and a copied link resolve to the same board", () => {
  const { page } = read("#board/abc");
  const first = itemHref(page, "123", "abc:123");
  assert.equal(first, "#board/abc/item/123");
  const second = itemHref(read(first).page, "456", "abc:456");
  assert.equal(second, "#board/abc/item/456");
  assert.equal(read(second).item, "456");
  assert.equal(pageHref(read(second).page), "#board/abc");
});

test("the same item in two sections has two distinct destinations", () => {
  const { page } = read("#board/abc/section/def");
  const first = itemHref(page, "123", "def:123");
  const other = itemHref(page, "123", "fed:123");
  assert.equal(first, "#board/abc/section/def/item/123");
  assert.equal(other, "#board/abc/section/fed/item/123");
  assert.equal(read(first).page.section, "def");
  assert.equal(pageHref(read(other).page), "#board/abc/section/fed");
});

test("review links retain the draft version without carrying it to another item", () => {
  const { page } = read("#board/abc");
  const draft = read(itemHref(page, "123", undefined, 5));
  assert.equal(draft.version, 5);
  assert.equal(draft.item, "123");
  assert.equal(read(itemHref(draft.page, "456")).version, undefined);
});

test("standalone and shared selection links have deterministic galleries", () => {
  assert.equal(pageHref(read("#item/123").page), "#organize");
  const shared = read("#item/123", "/s/abc");
  assert.equal(pageHref(shared.page), "/s/abc");
  assert.equal(itemHref(shared.page, "456"), "#item/456");
  assert.equal(read("#board/def", "/s/abc").page.name, "board");
  assert.equal(read("").page.name, "journal");
  assert.equal(pageHref(read("#shorts/analytics").page), "#shorts/analytics");
});
