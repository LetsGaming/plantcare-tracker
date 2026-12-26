/** Mount helper and Ionic stubs shared by the component picker tests. */

import { defineComponent, h, reactive } from "vue";
import { mount } from "@vue/test-utils";
import ComponentSelection from "@/features/substrates/components/ComponentSelection.vue";

const passthrough = (tag = "div") =>
  defineComponent({
    render() {
      return h(tag, this.$slots.default?.());
    },
  });

const IonCheckboxStub = defineComponent({
  emits: ["ionChange"],
  render() {
    return h("label", [
      h("input", { type: "checkbox", onChange: () => this.$emit("ionChange") }),
      this.$slots.default?.(),
    ]);
  },
});

const IonInputStub = defineComponent({
  emits: ["ionInput", "ionBlur"],
  render() {
    return h("input", {
      class: "part-field",
      onInput: (event: Event) =>
        this.$emit("ionInput", { detail: { value: (event.target as HTMLInputElement).value } }),
      onBlur: () => this.$emit("ionBlur"),
    });
  },
});

const IonSearchbarStub = defineComponent({
  emits: ["ionInput"],
  render() {
    return h("input", {
      class: "search-field",
      onInput: (event: Event) =>
        this.$emit("ionInput", { detail: { value: (event.target as HTMLInputElement).value } }),
    });
  },
});

export const IonInfiniteScrollStub = defineComponent({
  name: "IonInfiniteScroll",
  emits: ["ionInfinite"],
  render() {
    return h("div", { class: "infinite" }, this.$slots.default?.());
  },
});

const stubs = {
  IonItem: passthrough(),
  IonInfiniteScroll: IonInfiniteScrollStub,
  IonInfiniteScrollContent: passthrough(),
  IonCheckbox: IonCheckboxStub,
  IonInput: IonInputStub,
  IonSearchbar: IonSearchbarStub,
};

export const catalogue = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `Component ${String(i + 1).padStart(2, "0")}`,
    fineness: "Fine",
    searchText: `component ${String(i + 1).padStart(2, "0")}\nfine`,
  }));

export const mountPicker = (
  options: {
    count?: number;
    selected?: number[];
    parts?: Record<number, number | string>;
    components?: ReturnType<typeof catalogue>;
    loading?: boolean;
  } = {},
) => {
  const updates: string[] = [];
  const selectedIds = reactive(options.selected ?? [1, 2, 3]);
  const parts = reactive<Record<number, number | string>>(
    options.parts ?? { 1: "1", 2: "2", 3: "3" },
  );
  const wrapper = mount(ComponentSelection, {
    props: {
      title: "Select",
      components: options.components ?? catalogue(options.count ?? 40),
      selectedComponentIds: selectedIds,
      componentParts: parts,
      loading: options.loading,
    },
    global: {
      stubs,
      mixins: [
        {
          updated() {
            const name = (this as { $options: { name?: string } }).$options.name;
            if (name === "ComponentPartRow") updates.push(name);
          },
        },
      ],
    },
  });
  return { wrapper, updates, selectedIds, parts };
};

export const rowNames = (wrapper: ReturnType<typeof mountPicker>["wrapper"]) =>
  wrapper.findAll(".part-name").map((node) => node.text());
