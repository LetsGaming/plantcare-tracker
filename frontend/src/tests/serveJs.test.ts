/// <reference types="node" />
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const serveSource = path.resolve(__dirname, "..", "..", "serve.js");
const BODY = `console.log("${"x".repeat(2000)}");`;

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

const expectSecurityHeaders = (headers: http.IncomingHttpHeaders) => {
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["content-security-policy-report-only"]).toBe(CSP);
  expect(headers["content-security-policy"]).toBeUndefined();
};

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

let root: string;
let port: number;
let child: ChildProcess;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port: p } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(p));
    });
  });
}

function request(
  method: string,
  urlPath: string,
  headers: Record<string, string> = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on("error", reject);
    req.end();
  });
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "serve-js-"));
  const dist = path.join(root, "dist");
  fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
  fs.writeFileSync(path.join(root, "secret.txt"), "top secret");
  fs.writeFileSync(path.join(dist, "index.html"), "<html>shell</html>");
  fs.writeFileSync(path.join(dist, "sw.js"), BODY);
  fs.writeFileSync(path.join(dist, "workbox-1a2b3c4d.js"), BODY);
  fs.writeFileSync(path.join(dist, "assets", "index-Ab12Cd34.js"), BODY);
  fs.writeFileSync(path.join(dist, "assets", "index-Ab12Cd34.js.gz"), gzipSync(BODY));
  fs.writeFileSync(path.join(dist, "assets", "index-Ab12Cd34.js.br"), brotliCompressSync(BODY));
  fs.writeFileSync(path.join(dist, "assets", "only-gz-Ef56Gh78.css"), "a{}");
  fs.writeFileSync(path.join(dist, "assets", "only-gz-Ef56Gh78.css.gz"), gzipSync("a{}"));
  fs.writeFileSync(path.join(dist, "assets", "plain.js"), BODY);

  // serve.js is CommonJS but the package is "type": "module"; deploy copies it as serve.cjs.
  const script = path.join(root, "serve.cjs");
  fs.copyFileSync(serveSource, script);

  port = await freePort();
  child = spawn(process.execPath, [script], {
    env: {
      ...process.env,
      PORT: String(port),
      BIND_HOST: "127.0.0.1",
      DIST_DIR: dist,
      BACKEND_PORT: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("serve.js did not start")), 10000);
    child.stdout?.on("data", (d: Buffer) => {
      if (d.toString().includes(String(port))) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on("exit", (code) => reject(new Error(`serve.js exited with ${code}`)));
  });
}, 15000);

afterAll(() => {
  child?.kill();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("serve.js static files", () => {
  it("marks hashed assets immutable and everything else revalidating", async () => {
    const hashed = await request("GET", "/assets/index-Ab12Cd34.js");
    expect(hashed.headers["cache-control"]).toBe("public, max-age=31536000, immutable");

    const workbox = await request("GET", "/workbox-1a2b3c4d.js");
    expect(workbox.headers["cache-control"]).toBe("public, max-age=31536000, immutable");

    for (const urlPath of ["/sw.js", "/index.html", "/assets/plain.js"]) {
      const reply = await request("GET", urlPath);
      expect(reply.status).toBe(200);
      expect(reply.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("prefers brotli, then gzip, then the plain file, with Vary", async () => {
    const br = await request("GET", "/assets/index-Ab12Cd34.js", {
      "accept-encoding": "gzip, deflate, br",
    });
    expect(br.headers["content-encoding"]).toBe("br");
    expect(br.headers.vary).toBe("Accept-Encoding");
    expect(br.headers["content-type"]).toBe("application/javascript; charset=utf-8");
    expect(br.body.equals(brotliCompressSync(BODY))).toBe(true);

    const gz = await request("GET", "/assets/index-Ab12Cd34.js", { "accept-encoding": "gzip" });
    expect(gz.headers["content-encoding"]).toBe("gzip");
    expect(gz.headers["content-length"]).toBe(String(gz.body.length));

    const refused = await request("GET", "/assets/index-Ab12Cd34.js", {
      "accept-encoding": "br;q=0, gzip;q=0",
    });
    expect(refused.headers["content-encoding"]).toBeUndefined();
    expect(refused.body.toString()).toBe(BODY);
    expect(refused.headers.vary).toBe("Accept-Encoding");

    const fallback = await request("GET", "/assets/only-gz-Ef56Gh78.css", {
      "accept-encoding": "br, gzip",
    });
    expect(fallback.headers["content-encoding"]).toBe("gzip");
    expect(fallback.headers["content-type"]).toBe("text/css; charset=utf-8");
  });

  it("answers conditional requests with 304", async () => {
    const first = await request("GET", "/assets/index-Ab12Cd34.js", { "accept-encoding": "gzip" });
    const etag = first.headers.etag as string;
    expect(etag).toBeTruthy();
    expect(first.headers["last-modified"]).toBeTruthy();

    const byEtag = await request("GET", "/assets/index-Ab12Cd34.js", {
      "accept-encoding": "gzip",
      "if-none-match": etag,
    });
    expect(byEtag.status).toBe(304);
    expect(byEtag.body.length).toBe(0);

    const byDate = await request("GET", "/assets/index-Ab12Cd34.js", {
      "accept-encoding": "gzip",
      "if-modified-since": first.headers["last-modified"] as string,
    });
    expect(byDate.status).toBe(304);

    const stale = await request("GET", "/assets/index-Ab12Cd34.js", {
      "accept-encoding": "gzip",
      "if-none-match": 'W/"0-0"',
    });
    expect(stale.status).toBe(200);

    const otherEncoding = await request("GET", "/assets/index-Ab12Cd34.js", {
      "accept-encoding": "br",
      "if-none-match": etag,
    });
    expect(otherEncoding.status).toBe(200);
  });

  it("supports HEAD without a body", async () => {
    const reply = await request("HEAD", "/assets/index-Ab12Cd34.js", { "accept-encoding": "gzip" });
    expect(reply.status).toBe(200);
    expect(reply.body.length).toBe(0);
    expect(Number(reply.headers["content-length"])).toBe(gzipSync(BODY).length);
  });

  it("falls back to index.html for navigation requests only", async () => {
    const route = await request("GET", "/tabs/plants");
    expect(route.status).toBe(200);
    expect(route.body.toString()).toBe("<html>shell</html>");
    expect(route.headers["cache-control"]).toBe("no-cache");

    const missing = await request("GET", "/assets/missing-Zz99Yy88.js");
    expect(missing.status).toBe(404);
  });

  it("rejects path traversal", async () => {
    for (const urlPath of [
      "/..%2fsecret.txt",
      "/%2e%2e%2fsecret.txt",
      "/assets/..%2f..%2fsecret.txt",
    ]) {
      const reply = await request("GET", urlPath);
      expect(reply.status).toBe(403);
      expect(reply.body.toString()).not.toContain("top secret");
    }
    expect((await request("GET", "/%00")).status).toBe(403);
    expect((await request("GET", "/%E0%A4%A")).status).toBe(403);
  });

  it("rejects other methods", async () => {
    expect((await request("POST", "/index.html")).status).toBe(405);
  });

  it("sends the security headers on every kind of answer", async () => {
    const asset = await request("GET", "/assets/index-Ab12Cd34.js");
    expect(asset.status).toBe(200);
    expectSecurityHeaders(asset.headers);

    const notModified = await request("GET", "/assets/index-Ab12Cd34.js", {
      "if-none-match": String(asset.headers.etag),
    });
    expect(notModified.status).toBe(304);
    expectSecurityHeaders(notModified.headers);

    const missing = await request("GET", "/assets/missing.png");
    expect(missing.status).toBe(404);
    expectSecurityHeaders(missing.headers);

    const shell = await request("GET", "/plants/1");
    expect(shell.status).toBe(200);
    expectSecurityHeaders(shell.headers);

    const wrongMethod = await request("POST", "/index.html");
    expect(wrongMethod.status).toBe(405);
    expectSecurityHeaders(wrongMethod.headers);

    const unreachable = await request("GET", "/api/anything");
    expect(unreachable.status).toBe(502);
    expectSecurityHeaders(unreachable.headers);
  });
});

describe("serve.js backend proxy", () => {
  let backend: http.Server;
  let proxy: ChildProcess;
  let proxyPort: number;
  let backendRoot: string;
  let backendRequestClosed: Promise<void>;
  let signalRequestClosed: () => void;

  beforeAll(async () => {
    backendRequestClosed = new Promise((resolve) => (signalRequestClosed = resolve));
    backend = http.createServer((req, res) => {
      if (req.url === "/api/echo") {
        res.writeHead(200, { "Content-Type": "text/plain", "X-Seen-Host": req.headers.host ?? "" });
        res.end("pong");
        return;
      }
      if (req.url === "/api/own-headers") {
        res.writeHead(200, { "X-Frame-Options": "DENY" });
        res.end();
        return;
      }
      if (req.url === "/api/stream") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.write("first");
        res.on("close", () => signalRequestClosed());
        return;
      }
      res.writeHead(404).end();
    });
    const backendPort = await new Promise<number>((resolve) =>
      backend.listen(0, "127.0.0.1", () => resolve((backend.address() as net.AddressInfo).port)),
    );

    backendRoot = fs.mkdtempSync(path.join(os.tmpdir(), "serve-js-proxy-"));
    const script = path.join(backendRoot, "serve.cjs");
    fs.copyFileSync(serveSource, script);
    proxyPort = await freePort();
    proxy = spawn(process.execPath, [script], {
      env: {
        ...process.env,
        PORT: String(proxyPort),
        BIND_HOST: "127.0.0.1",
        DIST_DIR: backendRoot,
        BACKEND_HOST: "127.0.0.1",
        BACKEND_PORT: String(backendPort),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("serve.js did not start")), 10000);
      proxy.stdout?.on("data", (d: Buffer) => {
        if (d.toString().includes(String(proxyPort))) {
          clearTimeout(timer);
          resolve();
        }
      });
      proxy.on("exit", (code) => reject(new Error(`serve.js exited with ${code}`)));
    });
  }, 15000);

  afterAll(async () => {
    proxy?.kill();
    backend?.closeAllConnections();
    await new Promise((resolve) => backend?.close(resolve));
    fs.rmSync(backendRoot, { recursive: true, force: true });
  });

  it("forwards a request to the backend and returns its answer", async () => {
    const reply = await new Promise<Reply>((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port: proxyPort, path: "/api/echo" }, (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: Buffer.concat(chunks),
            }),
          );
        })
        .on("error", reject);
    });
    expect(reply.status).toBe(200);
    expect(reply.body.toString()).toBe("pong");
    expect(reply.headers["x-seen-host"]).toMatch(/^127\.0\.0\.1:\d+$/);
    expectSecurityHeaders(reply.headers);
  });

  it("lets a header of the backend win over the default", async () => {
    const reply = await new Promise<Reply>((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port: proxyPort, path: "/api/own-headers" }, (res) => {
          res.resume();
          res.on("end", () =>
            resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.alloc(0) }),
          );
        })
        .on("error", reject);
    });
    expect(reply.headers["x-frame-options"]).toBe("DENY");
    expect(reply.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("closes the backend connection when the client disconnects mid response", async () => {
    await new Promise<void>((resolve, reject) => {
      const req = http.get({ host: "127.0.0.1", port: proxyPort, path: "/api/stream" }, (res) => {
        res.once("data", () => {
          req.destroy();
          resolve();
        });
      });
      req.on("error", (error) => {
        if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error);
      });
    });
    await Promise.race([
      backendRequestClosed,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("backend connection stayed open")), 5000),
      ),
    ]);
  });
});
