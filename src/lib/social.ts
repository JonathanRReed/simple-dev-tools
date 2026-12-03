import type { Metadata } from "next";

import { siteConfig } from "@/lib/site";

const SITE_TITLE = `${siteConfig.name} | Developer tools by ${siteConfig.author.name}`;

/** The site-wide social card. Pages override the title and description. */
export const siteOpenGraph = {
  type: "website",
  locale: "en_US",
  siteName: siteConfig.name,
  title: SITE_TITLE,
  description: siteConfig.description,
  images: [
    {
      url: "/og-image.png",
      width: 1200,
      height: 630,
      alt: `${siteConfig.name} by ${siteConfig.author.name}`,
    },
    {
      url: "/simple_dev_tools_logo_assets/simple-dev-tools-favicon-512x512.png",
      width: 512,
      height: 512,
      alt: siteConfig.name,
    },
  ],
} satisfies Metadata["openGraph"];

export const siteTwitter = {
  card: "summary_large_image",
  title: SITE_TITLE,
  description: siteConfig.description,
  creator: siteConfig.author.handle,
  images: ["/og-image.png"],
} satisfies Metadata["twitter"];

/**
 * Give a page its own social preview title and description. Next replaces a
 * parent's `openGraph` and `twitter` objects whole, so the shared card fields
 * are repeated here.
 */
export function withSocial(metadata: Metadata & { title: string; description: string }): Metadata {
  const title = `${metadata.title} | ${siteConfig.name}`;
  const canonical = metadata.alternates?.canonical;
  return {
    ...metadata,
    openGraph: {
      ...siteOpenGraph,
      title,
      description: metadata.description,
      ...(typeof canonical === "string" ? { url: canonical } : {}),
    },
    twitter: { ...siteTwitter, title, description: metadata.description },
  };
}
