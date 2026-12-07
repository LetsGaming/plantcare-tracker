/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, "../..", rel), "utf8");

const HEADERS = [
  "X-Content-Type-Options",
  "X-Frame-Options",
  "Referrer-Policy",
  "Content-Security-Policy-Report-Only",
];

describe("index.html", () => {
  it("has no inline script, so script-src 'self' holds", () => {
    const scripts = [...read("index.html").matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const [, attributes, body] of scripts) {
      expect(attributes).toContain("src=");
      expect(body.trim()).toBe("");
    }
  });
});

describe("nginx security headers", () => {
  const nginx = read("nginx.conf");
  const snippet = read("security-headers.conf");

  it("sets every header in the snippet with always", () => {
    for (const name of HEADERS) {
      expect(snippet).toMatch(new RegExp(`add_header ${name} "[^"]+" always;`));
    }
  });

  it("only reports violations of the policy", () => {
    expect(snippet).toContain("Content-Security-Policy-Report-Only");
    expect(snippet).not.toMatch(/add_header Content-Security-Policy "/);
  });

  it("includes the snippet in the server block and in every location that sets a header", () => {
    expect(nginx).toMatch(/^ {4}include \/etc\/nginx\/security-headers\.conf;/m);
    const locations = [...nginx.matchAll(/location [^{]+\{([^}]*)\}/g)].map((m) => m[1]);
    expect(locations.length).toBeGreaterThan(3);
    for (const body of locations.filter((b) => b.includes("add_header"))) {
      const complete =
        body.includes("security-headers.conf") || HEADERS.every((name) => body.includes(name));
      expect(complete, body).toBe(true);
    }
  });

  it("locks the uploads location down with its own policy", () => {
    const uploads = nginx.match(/location \/uploads\/ \{([^}]*)\}/)?.[1] ?? "";
    expect(uploads).toContain(
      `add_header Content-Security-Policy "default-src 'none'; sandbox" always;`,
    );
  });

  it("copies the snippet into the image", () => {
    expect(read("Dockerfile")).toContain(
      "COPY security-headers.conf /etc/nginx/security-headers.conf",
    );
  });
});
