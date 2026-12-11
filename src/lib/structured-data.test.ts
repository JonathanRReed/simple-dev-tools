import { expect, test } from "bun:test";

import { siteConfig, toolCatalog } from "./site";
import { siteJsonLd, toolJsonLd, toolListJsonLd } from "./structured-data";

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

test("tool pages emit WebPage metadata for each free tool", () => {
  const list = serialized<{ "@type": string; numberOfItems: number }>(toolListJsonLd);
  expect(list["@type"]).toBe("ItemList");
  expect(list.numberOfItems).toBe(toolCatalog.length);

  for (const tool of toolCatalog) {
    const node = serialized<Record<string, unknown>>(toolJsonLd(tool));
    expect(node["@context"]).toBe("https://schema.org");
    expect(node["@type"]).toBe("WebPage");
    expect(node.name).toBe(tool.title);
    expect(node.description).toBe(tool.description);
    expect(node.url).toBe(`${siteConfig.url}${tool.href}`);
    expect(node.inLanguage).toBe("en");
    expect(node.isAccessibleForFree).toBe(true);
    expect(node.keywords).toBe(tool.tags.join(", "));
    expect(node.isPartOf).toEqual({ "@id": `${siteConfig.url}/#website` });
    expect(node.creator).toEqual({ "@id": "https://jonathanrreed.com/about/#person" });
    expect(node.publisher).toEqual({ "@id": `${siteConfig.url}/#publisher` });
    expect("offers" in node).toBe(false);
    expect("aggregateRating" in node).toBe(false);
    expect("review" in node).toBe(false);
    expect("applicationCategory" in node).toBe(false);
  }
});
