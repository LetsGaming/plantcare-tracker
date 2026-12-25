/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/shared/services/general/StorageService", async () =>
  (await import("./helpers")).storageModule(),
);

import storageService from "@/shared/services/general/StorageService";
import {
  setDarkMode,
  isDarkMode,
  applyInitialTheme,
  THEME_MIRROR_KEY,
} from "@/shared/theme/darkMode";

const root = document.documentElement;

const metaContent = (): string | null =>
  document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null;

beforeEach(() => {
  document.head.innerHTML = '<meta name="theme-color" content="#000001" />';
  root.classList.remove("ion-palette-dark");
  root.style.removeProperty("--chrome-bg");
});

describe("setDarkMode", () => {
  it("toggles the palette class", async () => {
    await setDarkMode(true);
    expect(isDarkMode()).toBe(true);
    await setDarkMode(false);
    expect(isDarkMode()).toBe(false);
  });

  it("mirrors the chrome token of the active theme into theme-color", async () => {
    root.style.setProperty("--chrome-bg", "#14221a");
    await setDarkMode(true);
    expect(metaContent()).toBe("#14221a");

    root.style.setProperty("--chrome-bg", " #ffffff ");
    await setDarkMode(false);
    expect(metaContent()).toBe("#ffffff");
  });

  it("keeps the previous content when the token is unavailable", async () => {
    await setDarkMode(true);
    expect(metaContent()).toBe("#000001");
  });
});

describe("theme mirror", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    localStorage.clear();
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("is written when the theme changes", async () => {
    await setDarkMode(true);
    expect(localStorage.getItem(THEME_MIRROR_KEY)).toBe("dark");
    await setDarkMode(false);
    expect(localStorage.getItem(THEME_MIRROR_KEY)).toBe("light");
  });

  it("decides the first paint without waiting for storage", () => {
    localStorage.setItem(THEME_MIRROR_KEY, "dark");
    vi.mocked(storageService.get).mockReturnValueOnce(new Promise(() => undefined));
    void applyInitialTheme();
    expect(isDarkMode()).toBe(true);
  });

  it("lets the stored choice win and refreshes the mirror", async () => {
    localStorage.setItem(THEME_MIRROR_KEY, "dark");
    vi.mocked(storageService.get).mockResolvedValueOnce(false);
    await applyInitialTheme();
    expect(isDarkMode()).toBe(false);
    expect(localStorage.getItem(THEME_MIRROR_KEY)).toBe("light");
  });

  it("does not let a slow reconcile override a newer setDarkMode", async () => {
    let resolveStored: (value: boolean) => void = () => undefined;
    vi.mocked(storageService.get).mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        resolveStored = resolve;
      }),
    );
    const pending = applyInitialTheme();
    await setDarkMode(true);
    resolveStored(false);
    await pending;
    expect(isDarkMode()).toBe(true);
    expect(localStorage.getItem(THEME_MIRROR_KEY)).toBe("dark");
  });

  it("survives an unavailable localStorage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await expect(setDarkMode(true)).resolves.toBeUndefined();
    await expect(applyInitialTheme()).resolves.toBeUndefined();
  });

  it("is read by the boot script of index.html under the same key", () => {
    const html = fs.readFileSync(path.resolve(__dirname, "../../index.html"), "utf8");
    expect(html).toMatch(/<script src="\/theme-boot\.js"><\/script>/);
    const boot = fs.readFileSync(path.resolve(__dirname, "../../public/theme-boot.js"), "utf8");
    expect(boot).toContain(THEME_MIRROR_KEY);
    expect(boot).toContain("ion-palette-dark");
    expect(boot).toContain("colorScheme");
  });
});

describe("build config", () => {
  const config = fs.readFileSync(path.resolve(__dirname, "../../vite.config.ts"), "utf8");

  it("keeps vendor-charts out of the html modulepreload list", () => {
    const resolveBlock = config.slice(config.indexOf("resolveDependencies"));
    expect(resolveBlock).toContain('hostType === "html"');
    expect(resolveBlock).toContain('!dep.includes("vendor-charts")');
  });
});

describe("source guards", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../shared/theme/darkMode.ts"), "utf8");

  it("darkMode.ts holds no hex literal", () => {
    expect(source.length).toBeGreaterThan(0);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  const vueFiles = import.meta.glob("../**/*.vue", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;

  it.each(["OverviewHeader.vue", "DetailsHeader.vue", "AdminHeader.vue", "SideMenu.vue"])(
    "%s no longer paints its header solid primary",
    (name) => {
      const entry = Object.entries(vueFiles).find(([file]) => file.endsWith("/" + name));
      expect(entry).toBeDefined();
      const text = entry![1];
      expect(text.length).toBeGreaterThan(0);
      expect(text).not.toContain("--background: var(--ion-color-primary)");
    },
  );
});
