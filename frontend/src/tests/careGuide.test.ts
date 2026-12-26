/**
 * Tests for the care guide card: start on request, the sourced sections, what is said when data is missing,
 * the nature block, the links and the error states.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";

vi.mock("@/shared/services/general/ToastService", () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn(), showToastWithAction: vi.fn() },
}));
vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: {
    t: (key: string, vars?: Record<string, string>) =>
      vars ? `${key} ${Object.values(vars).join(" ")}` : key,
    getLocale: () => "en",
  },
}));

import CareGuide from "@/features/plants/components/CareGuide.vue";
import guideSource from "@/features/plants/components/CareGuide.vue?raw";
import scrollSource from "@/features/plants/components/CareScroll.vue?raw";
import { careKey, useCareStore, type CareEntry } from "@/features/plants/stores/care";
import { careLink, careNote, careProfile } from "./careFixtures";

const settle = async () => {
  for (let i = 0; i < 8; i++) await nextTick();
};

const entry = (over: Partial<CareEntry> = {}): CareEntry => ({
  profile: careProfile(),
  profileAt: Date.now(),
  links: [careLink()],
  linksAt: Date.now(),
  ...over,
});

const mountGuide = async ({
  species = "Monstera deliciosa" as string | null,
  name = "Monty",
  loaded = entry(),
  cached = false,
  profileFails = false,
  linksFail = false,
} = {}) => {
  const pinia = createTestingPinia({ createSpy: vi.fn, stubActions: true });
  const store = useCareStore(pinia);
  const commit = () => (store.entries[careKey({ species: species ?? "", name })] = loaded);
  vi.mocked(store.loadCached).mockImplementation(async () => {
    if (cached) commit();
    return cached;
  });
  vi.mocked(store.loadProfile).mockImplementation(async () => {
    if (profileFails) throw new Error("down");
    commit();
  });
  vi.mocked(store.loadLinks).mockImplementation(async () => {
    if (linksFail) throw new Error("down");
  });
  const wrapper = mount(CareGuide, {
    props: { species, name },
    global: {
      plugins: [pinia],
      stubs: {
        IonButton: { template: "<button><slot /></button>" },
        IonSpinner: true,
        IonIcon: true,
      },
    },
  });
  await settle();
  return { wrapper, store };
};

const SUBJECT = { species: "Monstera deliciosa", name: "Monty" };

type Wrapper = Awaited<ReturnType<typeof mountGuide>>["wrapper"];
const button = (wrapper: Wrapper, text: string) =>
  wrapper.findAll("button").find((b) => b.text() === text);
const show = async (wrapper: Wrapper) => {
  await button(wrapper, "careGuide.show")!.trigger("click");
  await settle();
};
const section = (wrapper: Wrapper, key: string) => wrapper.find(`[data-field="${key}"]`);

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));

describe("CareGuide", () => {
  it("loads nothing until asked", async () => {
    const { wrapper, store } = await mountGuide();
    expect(store.loadProfile).not.toHaveBeenCalled();
    expect(store.loadLinks).not.toHaveBeenCalled();
    await show(wrapper);
    expect(store.loadProfile).toHaveBeenCalledWith(SUBJECT, { force: false });
    expect(store.loadLinks).toHaveBeenCalledWith(SUBJECT, { force: false });
    expect(button(wrapper, "careGuide.show")).toBeUndefined();
  });

  it("shows a cached guide at once", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    expect(section(wrapper, "light").text()).toContain("Bright light.");
  });

  it("asks for a species when the plant has neither species nor name", async () => {
    const { wrapper } = await mountGuide({ species: null, name: "" });
    expect(wrapper.text()).toContain("care.no_species");
    expect(button(wrapper, "careGuide.show")).toBeUndefined();
  });

  it("goes by the name when the species is empty", async () => {
    const { wrapper, store } = await mountGuide({ species: null, name: "Hoya kerrii" });
    expect(wrapper.text()).toContain("care.by_name");
    await show(wrapper);
    expect(store.loadProfile).toHaveBeenCalledWith(
      { species: "", name: "Hoya kerrii" },
      { force: false },
    );
  });

  it("starts over for another name", async () => {
    const { wrapper } = await mountGuide();
    await show(wrapper);
    await wrapper.setProps({ name: "Fenster" });
    await settle();
    expect(button(wrapper, "careGuide.show")).toBeDefined();
  });

  it("shows every section with its sources reachable", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    const keys = wrapper.findAll("[data-field]").map((s) => s.attributes("data-field"));
    expect(keys).toEqual([
      "light",
      "water",
      "humidity",
      "temperature",
      "substrate",
      "fertilizer",
      "toxicity",
      "problems",
    ]);
    const source = section(wrapper, "light").find("details a");
    expect(source.attributes()).toMatchObject({
      href: "https://www.rhs.org.uk/plants/monstera/growing-guide",
      target: "_blank",
      rel: "noopener noreferrer",
    });
    expect(source.text()).toBe("rhs.org.uk, growing-guide");
  });

  it("says that there is no reliable source for an empty field", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    const fertilizer = section(wrapper, "fertilizer");
    expect(fertilizer.text()).toContain("care.no_source");
    expect(fertilizer.find("details").exists()).toBe(false);
  });

  it.each(["toxic", "nontoxic", "unknown"] as const)(
    "labels toxicity %s and keeps the profile text",
    async (level) => {
      const profile = careProfile();
      profile.fields.toxicity.level = level;
      const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile }) });
      const toxicity = section(wrapper, "toxicity");
      expect(toxicity.text()).toContain(`care.toxicity.${level}`);
      expect(toxicity.text()).toContain("Calcium oxalate crystals.");
    },
  );

  it("presents the native climate as where it grows, with its basis and attribution", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    const nature = wrapper.find(".nature");
    expect(nature.find("h3").text()).toBe("care.nature.title");
    expect(nature.text()).toContain("care.nature.not_indoor");
    expect(nature.text()).toContain("Mexico Southeast, Guatemala");
    expect(nature.text()).toContain("care.range 20 27 °C");
    expect(nature.text()).toContain("care.nature.basis_species 42");
    expect(nature.text()).toContain("Occurrence data retrieved from GBIF.org.");
    expect(nature.text()).toContain("CC BY 4.0");
  });

  it("says when the range describes the genus", async () => {
    const profile = careProfile();
    Object.assign(profile.nature!, { scope: "genus", speciesCount: 12, areas: null, tempC: null });
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile }) });
    expect(wrapper.find(".nature").text()).toContain("care.nature.basis_genus 12 42 Monstera");
    expect(wrapper.find(".nature").text()).not.toContain("care.nature.areas");
  });

  it("says that there is no profile and still shows the links", async () => {
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile: null }) });
    expect(wrapper.text()).toContain("care.no_profile");
    expect(wrapper.findAll("[data-field]")).toHaveLength(0);
    expect(wrapper.find(".link").exists()).toBe(true);
  });

  it("shows shop, title and a price only for an offer on sale", async () => {
    const links = [
      careLink({ source: "a", sourceName: "Shop A", title: "Albo", price: 12.5, onSale: true }),
      careLink({ source: "b", sourceName: "Shop B", title: "Green", price: 9, onSale: false }),
    ];
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ links }) });
    const [first, second] = wrapper.findAll(".link");
    expect(first.text()).toContain("Shop A");
    expect(first.text()).toContain("Albo");
    expect(first.text()).toContain("€12.50");
    expect(second.text()).not.toContain("€");
  });

  it("says that no link was found", async () => {
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ links: [] }) });
    expect(wrapper.text()).toContain("care.links.none");
  });

  it("shows an error with a retry that forces a new load", async () => {
    const { wrapper, store } = await mountGuide({ profileFails: true });
    await show(wrapper);
    expect(wrapper.find('[role="alert"]').text()).toContain("care.error");
    await button(wrapper, "state.retry")!.trigger("click");
    expect(store.loadProfile).toHaveBeenLastCalledWith(SUBJECT, { force: true });
  });

  it("keeps the profile when only the links fail", async () => {
    const { wrapper } = await mountGuide({ linksFail: true, loaded: entry({ links: undefined }) });
    await show(wrapper);
    expect(section(wrapper, "light").exists()).toBe(true);
    expect(wrapper.text()).toContain("care.links.error");
  });

  it("starts over for another species", async () => {
    const { wrapper } = await mountGuide({ cached: false });
    await show(wrapper);
    await wrapper.setProps({ species: "Hoya kerrii" });
    await settle();
    expect(button(wrapper, "careGuide.show")).toBeDefined();
    expect(wrapper.findAll("[data-field]")).toHaveLength(0);
  });

  it("keeps a status line for screen readers", async () => {
    const { wrapper } = await mountGuide();
    expect(wrapper.find('p[role="status"]').exists()).toBe(true);
    await show(wrapper);
    expect(wrapper.find('p[role="status"]').text()).toContain("care.ready");
  });
  it("says what the plant was recognised as and how to correct it", async () => {
    const profile = careProfile({
      identity: {
        genus: "Monstera",
        species: "deliciosa",
        variety: "Albo",
        variegation: ["albo"],
        label: "Monstera deliciosa 'Albo'",
      },
    });
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile }) });
    expect(wrapper.text()).toContain("care.recognised Monstera deliciosa 'Albo'");
    expect(wrapper.text()).toContain("care.recognised_hint");
  });

  it("shows no recognition line for an answer without an identity", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    expect(wrapper.text()).not.toContain("care.recognised");
    expect(wrapper.find(".care-note").exists()).toBe(false);
  });

  it("puts a note under its section, above the genus text, with its sources", async () => {
    const profile = careProfile({ notes: [careNote()] });
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile }) });
    const light = section(wrapper, "light");
    const note = light.find(".care-note");
    expect(note.text()).toContain("care.note_for Albo");
    expect(note.text()).toContain("Variegated leaves need more light.");
    expect(note.text()).not.toContain("care.grower_advice");
    expect(note.find("a").attributes("href")).toBe("https://example.org/papers/variegation");
    expect(light.html().indexOf("Variegated")).toBeLessThan(light.html().indexOf("Bright light."));
    expect(section(wrapper, "water").find(".care-note").exists()).toBe(false);
  });

  it("marks a grower note as grower advice", async () => {
    const profile = careProfile({ notes: [careNote({ kind: "grower" })] });
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile }) });
    expect(wrapper.find(".care-note").text()).toContain("care.grower_advice");
  });

  it("shows a section that has a note and no genus text", async () => {
    const profile = careProfile({ notes: [careNote({ section: "fertilizer" })] });
    delete (profile.fields as Partial<typeof profile.fields>).water;
    profile.notes!.push(careNote({ section: "water", text: "Keep it drier." }));
    const { wrapper } = await mountGuide({ cached: true, loaded: entry({ profile }) });
    const fertilizer = section(wrapper, "fertilizer");
    expect(fertilizer.find(".care-note").exists()).toBe(true);
    expect(fertilizer.text()).not.toContain("care.no_source");
    expect(section(wrapper, "water").text()).toContain("Keep it drier.");
  });
  it("scrolls the long content in a named, keyboard reachable area below the title", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    const area = wrapper.find(".care-scroll");
    expect(area.attributes()).toMatchObject({
      tabindex: "0",
      role: "region",
      "aria-label": "care.scroll_label",
    });
    expect(area.find(".guide-title").exists()).toBe(false);
    expect(area.find("[data-field]").exists()).toBe(true);
    expect(area.find(".link").exists()).toBe(true);
  });

  it("has no scroll area in the short states", async () => {
    const { wrapper } = await mountGuide();
    expect(wrapper.find(".care-scroll").exists()).toBe(false);
  });

  it("keeps a drag in the scrolled area away from the pull to refresh of the page", async () => {
    const { wrapper } = await mountGuide({ cached: true });
    const reachedPage = vi.fn();
    wrapper.element.addEventListener("touchstart", reachedPage);
    const area = wrapper.find(".care-scroll");
    await area.trigger("touchstart");
    expect(reachedPage).toHaveBeenCalledTimes(1);
    area.element.scrollTop = 40;
    await area.trigger("touchstart");
    expect(reachedPage).toHaveBeenCalledTimes(1);
  });
  // jsdom has no layout, so the two rules the scroll area stands on are pinned here.
  it("caps the card and keeps hidden link texts from stretching the page", () => {
    expect(guideSource).toContain("max-height: 70dvh;");
    expect(scrollSource).toMatch(/\.care-scroll \{[^}]*position: relative;/);
  });
});
