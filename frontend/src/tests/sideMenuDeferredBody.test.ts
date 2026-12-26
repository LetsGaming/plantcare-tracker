/** The menu is off screen on a phone, so its content mounts after the first paint. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";
import SideMenu from "@/components/SideMenu.vue";

const passthrough = (name: string) =>
  defineComponent({
    name,
    render() {
      return h("div", this.$slots.default?.());
    },
  });

const stubs = {
  IonMenu: passthrough("IonMenu"),
  IonHeader: passthrough("IonHeader"),
  IonToolbar: passthrough("IonToolbar"),
  IonContent: passthrough("IonContent"),
  IonFooter: passthrough("IonFooter"),
  IonList: passthrough("IonList"),
  IonItem: passthrough("IonItem"),
  IonModal: true,
  IconButton: true,
  MenuNavSection: true,
  MenuAccountSections: true,
  MenuPreferences: true,
};

let idle: (() => void)[] = [];

const mountMenu = (pinned = false) =>
  mount(SideMenu, {
    props: { pinned },
    global: { plugins: [createTestingPinia({ createSpy: vi.fn })], stubs },
  });

const hasBody = (wrapper: ReturnType<typeof mountMenu>) =>
  wrapper.find("menu-nav-section-stub").exists() &&
  wrapper.find("menu-account-sections-stub").exists() &&
  wrapper.text().includes("shell.logout");

beforeEach(() => {
  idle = [];
  vi.stubGlobal("requestIdleCallback", (run: () => void) => idle.push(run));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("side menu content", () => {
  it("is not mounted with the closed menu", () => {
    const wrapper = mountMenu();
    expect(wrapper.find("menu-nav-section-stub").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("shell.logout");
  });

  it("mounts once the browser is idle", async () => {
    const wrapper = mountMenu();
    idle.forEach((run) => run());
    await nextTick();
    expect(hasBody(wrapper)).toBe(true);
  });

  it("mounts as soon as the menu starts to open", async () => {
    const wrapper = mountMenu();
    wrapper.findComponent({ name: "IonMenu" }).vm.$emit("ionWillOpen");
    await nextTick();
    expect(hasBody(wrapper)).toBe(true);
  });

  it("does not wait when the menu is pinned beside the page", () => {
    expect(hasBody(mountMenu(true))).toBe(true);
  });
});
