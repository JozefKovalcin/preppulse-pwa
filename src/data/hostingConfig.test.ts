import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface HostingHeader {
  source: string;
  headers: Array<{ key: string; value: string }>;
}

interface HostingRedirect {
  source: string;
  destination: string;
  type: number;
}

interface HostingSiteConfig {
  site?: string;
  public: string;
  headers?: HostingHeader[];
  redirects?: HostingRedirect[];
}

const config = JSON.parse(
  readFileSync("firebase.json", "utf8")
) as {
  hosting: HostingSiteConfig | HostingSiteConfig[];
};

const sites = Array.isArray(config.hosting) ? config.hosting : [config.hosting];
const primarySite = sites.find((s) => s.site === "preppulse-pwa");
const legacySite = sites.find((s) => s.site === "tracker-26f7b");

function cacheControl(site: HostingSiteConfig | undefined, source: string) {
  return site?.headers
    ?.find((rule) => rule.source === source)
    ?.headers.find((header) => header.key === "Cache-Control")
    ?.value;
}

describe("Firebase Hosting multi-site configuration", () => {
  it("deploys PrepPulse dist to preppulse-pwa", () => {
    expect(primarySite).toBeDefined();
    expect(primarySite?.public).toBe("dist");
  });

  it.each(["/", "/index.html", "/sw.js", "/registerSW.js"])(
    "always revalidates %s on preppulse-pwa",
    (source) => {
      expect(cacheControl(primarySite, source)).toBe(
        "no-cache, no-store, must-revalidate"
      );
    }
  );

  it("keeps hashed application assets immutable on preppulse-pwa", () => {
    expect(cacheControl(primarySite, "/assets/**")).toBe(
      "public, max-age=31536000, immutable"
    );
  });

  it("redirects legacy tracker-26f7b root to https://preppulse-pwa.web.app and keeps /sw.js uncached for PWA migration", () => {
    expect(legacySite).toBeDefined();
    expect(legacySite?.redirects).toContainEqual({
      source: "/",
      destination: "https://preppulse-pwa.web.app",
      type: 301
    });
    expect(cacheControl(legacySite, "/sw.js")).toBe(
      "no-cache, no-store, must-revalidate"
    );
  });
});
