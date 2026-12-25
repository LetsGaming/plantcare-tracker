import { defineComponent } from "vue";
import { onIonViewDidLeave, onIonViewWillEnter } from "@ionic/vue";

/**
 * Ionic reads option-based `ionViewWillEnter` hooks only from the page, never from mixins, so this
 * mixin registers composition hooks.
 */
export const pageActive = defineComponent({
  data() {
    return { pageActive: true };
  },
  created() {
    onIonViewWillEnter(() => {
      this.pageActive = true;
    }, this.$);
    onIonViewDidLeave(() => {
      this.pageActive = false;
    }, this.$);
  },
});

export const isActive = (vm: { pageActive?: boolean }): boolean => vm.pageActive !== false;
