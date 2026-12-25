// Captures every seeded screen for three accounts, or compares two capture folders.
//   node scripts/perf/screens.mjs --id <session> --out <dir>
//   node scripts/perf/screens.mjs --compare <dirA> <dirB>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { loadSession, parseFlags, repoRoot, requireId } from "./lib/session.mjs";
import { openPage } from "./lib/browser.mjs";

const PASSWORD = "DevPass123!";
const SETTLE_MS = 2500;
const VIEWPORT = { width: 390, height: 1800 };
const CHANNEL_TOLERANCE = 8;
// Share of differing pixels a screen may have. The admin and sales screens print times, and
// font smoothing moves a few pixels between two runs of the same build.
const ALLOWED_PERCENT = 0.05;
const ALLOWED_PERCENT_WITH_CLOCK = 0.5;
const SCREENS_WITH_CLOCK = /^admin-admin|-sales\.png$/;

const flags = parseFlags(process.argv.slice(2));

const login = async (apiBase, username) => {
  const response = await fetch(apiBase + "/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password: PASSWORD }),
  });
  if (!response.ok) throw new Error("login failed for " + username + ": " + response.status);
  return (await response.json()).data.accessToken;
};

const firstId = async (apiBase, token, resource, idKey) => {
  const response = await fetch(apiBase + "/" + resource + "?limit=1&scope=mine", {
    headers: { authorization: "Bearer " + token },
  });
  const body = await response.json();
  return body.data?.items?.[0]?.[idKey] ?? null;
};

const routesFor = (ids, isAdmin) =>
  [
    ["plants", "/tabs/plants"],
    ["water-round", "/tabs/plants/water"],
    ids.plant && ["plant-details", "/tabs/plants/details/" + ids.plant + "/0"],
    ["substrates", "/tabs/substrates"],
    ids.substrate && ["substrate-details", "/tabs/substrates/details/" + ids.substrate + "/0"],
    ["components", "/tabs/components"],
    ids.component && ["component-details", "/tabs/components/details/" + ids.component + "/0"],
    ["sales", "/tabs/sales"],
    ["profile", "/profile"],
    ["not-found", "/tabs/does-not-exist"],
    isAdmin && ["admin", "/tabs/admin"],
    isAdmin && ["admin-scrapers", "/tabs/admin/scrapers"],
  ].filter(Boolean);

const capture = async () => {
  const session = loadSession(requireId(flags));
  const out = path.resolve(String(flags.out));
  fs.mkdirSync(out, { recursive: true });
  const origin = "http://localhost:" + session.clientPort;
  const { context, close } = await openPage({ throttled: false });
  const shoot = async (page, name) => {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: path.join(out, name + ".png") });
    console.log("captured", name);
  };
  const newPage = async () => {
    const page = await context.newPage();
    await page.setViewportSize(VIEWPORT);
    await page.emulateMedia({ reducedMotion: "reduce" });
    return page;
  };

  try {
    for (const username of ["grower", "admin"]) {
      const token = await login(session.apiBase, username);
      const ids = {
        plant: await firstId(session.apiBase, token, "plants", "plant_id"),
        substrate: await firstId(session.apiBase, token, "substrates", "id"),
        component: await firstId(session.apiBase, token, "components", "id"),
      };
      const page = await newPage();
      for (const [name, route] of routesFor(ids, username === "admin")) {
        // The first load can land on the login page before the token is stored.
        for (let attempt = 0; attempt < 3; attempt++) {
          await page.goto(origin + "/?devToken=" + token + "#" + route);
          await page.reload();
          await page.waitForLoadState("networkidle").catch(() => {});
          if (!(await page.evaluate(() => window.location.hash.includes("/login")))) break;
        }
        await shoot(page, username + "-" + name);
      }
      await page.close();
    }

    const guestContext = await context.browser().newContext({
      viewport: VIEWPORT,
      isMobile: true,
      hasTouch: true,
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const guest = await guestContext.newPage();
    await guest.goto(origin + "/#/login");
    await shoot(guest, "loggedout-login");
    await guest.getByText(/continue as guest|als gast/i).first().click();
    await shoot(guest, "guest-plants");
    for (const [name, route] of [
      ["substrates", "/tabs/substrates"],
      ["components", "/tabs/components"],
      ["sales", "/tabs/sales"],
    ]) {
      await guest.evaluate((hash) => (window.location.hash = hash), route);
      await shoot(guest, "guest-" + name);
    }
    await guestContext.close();
  } finally {
    await close();
  }
};

const compare = async () => {
  const [dirA, dirB] = [flags.compare, process.argv[process.argv.indexOf("--compare") + 2]].map((dir) =>
    path.resolve(String(dir)),
  );
  const sharp = createRequire(path.join(repoRoot, "backend", "package.json"))("sharp");
  const raw = (file) => sharp(file).raw().toBuffer({ resolveWithObject: true });
  let failed = 0;
  for (const name of fs.readdirSync(dirA).filter((file) => file.endsWith(".png")).sort()) {
    const other = path.join(dirB, name);
    if (!fs.existsSync(other)) {
      console.log("MISSING", name);
      failed += 1;
      continue;
    }
    const [a, b] = await Promise.all([raw(path.join(dirA, name)), raw(other)]);
    if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
      console.log("SIZE", name);
      failed += 1;
      continue;
    }
    const { channels } = a.info;
    let differing = 0;
    for (let i = 0; i < a.data.length; i += channels) {
      for (let c = 0; c < 3; c++) {
        if (Math.abs(a.data[i + c] - b.data[i + c]) > CHANNEL_TOLERANCE) {
          differing += 1;
          break;
        }
      }
    }
    const share = (100 * differing) / (a.data.length / channels);
    const allowed = SCREENS_WITH_CLOCK.test(name) ? ALLOWED_PERCENT_WITH_CLOCK : ALLOWED_PERCENT;
    console.log(share <= allowed ? "same" : "DIFF", name, share.toFixed(3) + "%");
    if (share > allowed) failed += 1;
  }
  console.log(failed === 0 ? "all screens match" : failed + " screen(s) differ");
  process.exitCode = failed === 0 ? 0 : 1;
};

await (flags.compare ? compare() : capture());
