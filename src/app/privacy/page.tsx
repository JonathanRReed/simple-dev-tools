import type { Metadata } from "next";

import PageHeader from "@/components/layout/PageHeader";
import PageSection from "@/components/layout/PageSection";
import ToolPage from "@/components/layout/ToolPage";
import { siteConfig } from "@/lib/site";
import { withSocial } from "@/lib/social";

export const metadata: Metadata = withSocial({
  title: "Privacy",
  description:
    "How Simple Dev Tools handles your input, local storage, and network requests.",
  alternates: {
    canonical: "/privacy/",
  },
});

export default function PrivacyPage() {
  return (
    <ToolPage contentClassName="mx-auto max-w-3xl">
      <article className="flex flex-col gap-8">
        <PageHeader title="Privacy">
          <p>
            {siteConfig.name} is just a static site. There aren&apos;t any logins or user accounts,
            and there is no backend saving what you paste in.
          </p>
        </PageHeader>

        <PageSection title="What you paste">
          <p>
            Everything you put into the tools stays in your browser. A few of them rely on normal
            browser APIs like Web Crypto, clipboard copy, or file downloads, all on your own
            device.
          </p>
          <p>
            Some tools keep your last input in local storage so a page refresh doesn&apos;t wipe
            your work: JSON Workbench, SQLite Playground, Markdown Preview, Mermaid Editor,
            Timestamp Converter, Querystring Editor, Color &amp; Contrast, and the cron line in IDs
            &amp; Scheduling. Hit Reset inside the tool to clear it out. Security &amp; Tokens and
            File Hash Checker don&apos;t save what you type, since that&apos;s often a secret.
          </p>
          <p>
            If a share link or something you pasted replaces work you had saved in a tool, your
            earlier draft is kept, and a Restore earlier draft key puts it back. It stays until you
            use it or hit Reset.
          </p>
          <p>
            Pasting into the home page box or search bar hands your text over using this tab&apos;s
            session storage. The tool clears it right when it opens, so nothing gets put into a URL
            or your browser history. If your browser blocks session storage, the text waits in the
            page&apos;s memory instead, and it still never goes into a URL.
          </p>
        </PageSection>

        <PageSection title="Network requests">
          <p>
            The SQLite playground loads its SQL.js WebAssembly file directly from this site instead
            of a third party CDN. Schema &amp; Types Studio only fetches a remote file if you
            actually paste a URL and tell it to.
          </p>
          <p>
            Cloudflare hosts the site and adds two scripts to every page. One is Cloudflare Web
            Analytics, which reports the page address without anything after the #, how long the
            page took to load, and your browser and operating system version. The other is a bot
            check that runs in the page, sends a browser fingerprint back to Cloudflare, and sets
            one cookie called cf_clearance. Neither one gets what you type into a tool or
            what&apos;s in a share link.
          </p>
          <p>
            Even with everything running locally, I wouldn&apos;t paste real production secrets or
            private keys into any web tool.
          </p>
        </PageSection>
      </article>
    </ToolPage>
  );
}
