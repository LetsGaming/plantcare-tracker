import { describe, it, expect, vi } from "vitest";
import { shallowMount, flushPromises } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";

vi.mock("@/features/account/stores/session", () => ({
  useSessionStore: () => ({ isGuest: false, userId: 1, role: "user" }),
}));

vi.mock("@/shared/services/general/ToastService", () => ({
  default: {
    showError: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn(),
    showToastWithAction: vi.fn(),
  },
}));

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import PlantDetails from "@/features/plants/views/PlantDetails.vue";
import { usePlantsStore } from "@/features/plants/stores/plants";

const mountDetails = (images: unknown[]) => {
  const pinia = createTestingPinia({ createSpy: vi.fn });
  const store = usePlantsStore(pinia);
  store.mine.items = [
    {
      id: 5,
      userId: 1,
      name: "Monty",
      isPublic: true,
      cover: null,
      images,
    } as unknown as PlantView,
  ];
  return shallowMount(PlantDetails, {
    props: { id: "5" },
    global: { plugins: [pinia], renderStubDefaultSlot: true },
  });
};

describe("PlantDetails hero and gallery", () => {
  it("marks the photo area when the plant has gallery images", async () => {
    const wrapper = mountDetails([{ id: 1, url: "/a.jpg" }]);
    await flushPromises();
    expect(wrapper.find(".area-photo").classes()).toContain("has-gallery");
  });

  it("keeps the hero visible when the plant has no gallery images", async () => {
    const wrapper = mountDetails([]);
    await flushPromises();
    expect(wrapper.find(".area-photo").classes()).not.toContain("has-gallery");
  });

  it("hides the hero under the desktop breakpoint only", () => {
    const sources = import.meta.glob("../**/*.vue", {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    const key = Object.keys(sources).find((k) =>
      k.endsWith("features/plants/views/PlantDetails.vue"),
    );
    const source = sources[key as string];
    expect(source).toMatch(
      /@media \(max-width: 899px\) \{\s*\.has-gallery \.hero \{\s*display: none;/,
    );
  });
});
