import { expect, test } from "bun:test";

import { toolCatalog } from "./site";
import { siteJsonLd, toolJsonLd } from "./structured-data";

const idsIn = (value: unknown): string[] =>
  JSON.stringify(value).match(/"@id":"[^"]+"/g)?.map((m) => m.slice(7, -1)) ?? [];

// Assert on the serialized form, which is what actually reaches the page.
const serialized = <T>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T;

test("the site graph defines every id that other blocks point at", () => {
  const graph = serialized<{ "@graph": { "@id"?: string }[] }>(siteJsonLd)["@graph"];
  const defined = new Set(graph.flatMap((node) => (node["@id"] ? [node["@id"]] : [])));
  expect(defined.size).toBe(3);
  for (const tool of toolCatalog) {
    for (const id of idsIn(toolJsonLd(tool))) expect(defined.has(id)).toBe(true);
  }
});
