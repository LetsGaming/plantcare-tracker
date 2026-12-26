/** Tests for the photo gallery of the plant page: order, enlarging a photo and the upload action. */

import { describe, it, expect, vi } from "vitest";
import { flushPromises, shallowMount } from "@vue/test-utils";

vi.mock("@/features/account/stores/session", () => ({
  useSessionStore: () => ({ isGuest: false }),
}));
vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import HorizontalGallery from "@/features/plants/components/HorizontalGallery.vue";

const photo = (id: number, dateMs: number) => ({ id, dateMs, url: `/${id}.jpg` }) as ImageView;
const mountGallery = (images: ImageView[]) =>
  shallowMount(HorizontalGallery, {
    props: { images, plantName: "Monty" },
    global: { renderStubDefaultSlot: true },
  });

describe("HorizontalGallery", () => {
  it("shows the newest photo first", () => {
    const wrapper = mountGallery([photo(1, 1000), photo(2, 2000)]);
    const tiles = wrapper.findAllComponents({ name: "GalleryTile" });
    expect(tiles.map((tile) => tile.props("image").id)).toEqual([2, 1]);
  });

  it("enlarges a photo, hands it to the editor and closes again", async () => {
    const image = photo(1, 1000);
    const wrapper = mountGallery([image]);
    wrapper.findComponent({ name: "GalleryTile" }).vm.$emit("open");
    await flushPromises();
    const modal = wrapper.findComponent({ name: "ImageModal" });
    expect(modal.props("isOpen")).toBe(true);
    modal.vm.$emit("editClick");
    await flushPromises();
    expect(wrapper.emitted("edit-click")).toEqual([[image]]);
    expect(wrapper.findComponent({ name: "ImageModal" }).exists()).toBe(false);
  });

  it("offers the first upload when there is no photo", () => {
    const wrapper = mountGallery([]);
    const empty = wrapper.findComponent({ name: "StateBlock" });
    expect(empty.props("actionLabel")).toBe("plantdetail.upload_first");
    empty.vm.$emit("action");
    expect(wrapper.emitted("upload-click")).toHaveLength(1);
  });
});
