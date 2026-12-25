const parts = import.meta.glob<Record<string, string>>("../features/*/locales/en.ts", {
  eager: true,
  import: "default",
});

const messages: Record<string, string> = Object.assign(
  {
    /* =====================================================


   * Common / Global


   * ===================================================== */
    "common.yes": "Yes",
    "common.no": "No",
    "common.back": "Back",
    "label.new": "NEW",
    "label.language": "Language",
    "search.placeholder": "Search...",
    "image.alt": "{name} Image",

    /* Common actions */
    "action.save": "Save",
    "action.upload": "Upload",
    "action.back": "Back",

    /* Form */
    "form.next": "Next",
    "form.add": "Add",
    "form.edit": "Save changes",
    "form.waiting": "Please wait...",
    "form.required_field": "This field is required.",
    "form.required_fields": "Please fill in all required fields.",

    /* Toasts */
    "toast.retry": "Retry",
    "toast.dismiss": "Dismiss",

    /* =====================================================


   * Not Found Page


   * ===================================================== */
    "pageNotFound.title": "Page Not Found",
    "pageNotFound.message": "Sorry, the page you are looking for does not exist.",
    "pageNotFound.goHome": "Go to Home",

    /* =====================================================


   * Authentication


   * ===================================================== */
    "auth.missing_fields": "Please fill in all the fields.",
    "auth.invalid_credentials": "Invalid username or password",
    "auth.password_mismatch": "Passwords do not match.",
    "auth.register_success": "Registration successful. Please login.",
    "auth.register_failed": "Registration failed.",
    "auth.session_expired": "Session expired. You have been logged out.",
    "auth.refresh_failed": "Failed to refresh token. Logging out...",

    /* =====================================================


   * Menu / Navigation


   * ===================================================== */
    "menu.title": "Menu",
    "menu.collapse": "Collapse menu",
    "menu.expand": "Expand menu",
    "menu.profile": "Profile",
    "menu.dark_mode": "Dark Mode",

    /* Tabs */
    "tabs.debug": "Debug",

    /* Segments */
    "segment.all": "All",
    "segment.public": "Public",
    "segment.private": "Personal",
    "pullToRefresh.pull": "Pull to refresh",
    "pullToRefresh.refreshing": "Refreshing...",
    "pullToRefresh.loading": "Loading...",

    /* Plant fields */
    "plant.field.substrate": "Substrate",
    "plant.field.substrate_none": "Not set",
    "plant.image.upload": "Upload image",

    /* Component editing */
    "components.edit.error": "Error editing component",
    "components.delete.error": "Error deleting component",

    /* Component fields */
    "component.fineness.coarse": "Coarse",
    "component.fineness.medium": "Medium",
    "component.fineness.fine": "Fine",

    /* =====================================================


   * Images


   * ===================================================== */
    "image.label": "Image",
    "image.date_label": "Date",
    "image.upload.title": "Upload image",
    "image.upload.for_name": "Upload image for {name}",
    "image.upload.submit": "Upload",
    "image.select_error": "Please select an image.",

    /* =====================================================


   * Watering


   * ===================================================== */
    "watering.add.title": "Add watering",
    "watering.edit.title": "Edit watering",

    /* =====================================================


   * Overview / More Info


   * ===================================================== */
    "overview.more_details": "More details",
    "overview.items": "items",
    "overview.no_entries": "No entries found.",

    /* =====================================================


   * Modals


   * ===================================================== */
    "modal.delete.title": "Delete",
    "modal.delete": "Delete",
    "modal.cancel": "Cancel",
    "modal.delete.confirm_prefix": "Are you sure you want to",
    "modal.delete.confirm_suffix": "?",

    /* =====================================================


   * Generic Errors


   * ===================================================== */
    "error.fetch_failed": "Failed to fetch {resource}.",
    "error.action_failed": "Failed to {action} {resource}.",
    "state.loading": "Loading...",
    "state.error_title": "Something went wrong",
    "state.error_message": "We could not load this. Check your connection and try again.",
    "state.retry": "Try again",
    "state.not_found_title": "We could not find this",
    "state.not_found_message": "It may have been deleted, or it is private.",
    "state.back_to_list": "Back to the list",
    "state.no_results_title": 'No results for "{query}"',
    "state.no_results_message": "Check the spelling or clear the search.",
    "state.clear_search": "Clear search",
    "state.empty_plants_title": "No plants yet",
    "state.guest_hint": "Sign in to add your own plants.",
    "a11y.refresh": "Refresh",
    "a11y.scroll_top": "Back to top",
    "a11y.skip_to_content": "Skip to content",
    "a11y.logout": "Log out",
    "a11y.add": "Add",
    "a11y.edit": "Edit",
    "a11y.delete": "Delete",
    "a11y.upload_image": "Add photo",
    "a11y.close": "Close",
    "a11y.back": "Back",
    "a11y.menu": "Menu",
    "tabs.sales_new": "{count} new",
    "common.cancel": "Cancel",
    "offline.banner": "You are offline. Saved data is shown.",
    "offline.backOnline": "Back online.",
    "shell.section_account": "Account",
    "shell.section_tools": "Tools",
    "shell.section_admin": "Administration",
    "shell.section_preferences": "Settings",
    "shell.admin_dashboard": "Admin dashboard",
    "shell.admin_scrapers": "Scraper status",
    "shell.scrapers_attention": "{count} to check",
    "shell.profile": "Profile",
    "shell.reminders": "Reminders",
    "shell.reminders_settings": "Reminder settings",
    "shell.language": "Language",
    "shell.appearance": "Appearance",
    "shell.logout": "Log out",
    "shell.menu_label": "Main menu",
    "shell.close_menu": "Close menu",
    "shell.not_found_in_app": "This page does not exist.",
    "admin.no_access": "That area is only for administrators.",
    "subdetail.components_heading": "Components",
    "subdetail.public": "Public",
    "subdetail.parts_value": "{count} parts",
    "plantdetail.public": "Public",
    "plantdetail.private": "Private",
    "image.upload": "Uploading the image failed.",
    "toast2.network": "No connection. Check your network and try again.",
    "toast2.rate_limited": "Too many attempts. Please wait a moment and try again.",
    "toast2.server": "The server ran into a problem. Please try again in a moment.",
    "toast2.action_failed": "{resource}: that did not work. Please try again.",
    "form2.fix_fields": "Some fields need your attention.",
    "form2.error_required": "This field is required.",
    "form2.error_choose": "Please choose an option.",
    "form2.error_file": "Please choose a file.",
    "form2.delete_named": 'Delete "{name}"? This cannot be undone.',
    "form2.delete_generic": "Delete this item? This cannot be undone.",
    "form2.discard_title": "Discard your changes?",
    "form2.discard_message": "What you entered has not been saved yet.",
    "form2.discard_confirm": "Discard",
    "form2.keep_editing": "Keep editing",
    "a11y.show_password": "Show password",
    "a11y.hide_password": "Hide password",
    "upload2.remove": "Remove image",
    "upload2.error_type": "Please choose a JPEG or PNG image.",
    "upload2.error_size": "This image is larger than {max} MB.",
    "plantlist.watered": "watered {when}",
    "plantlist.never": "Not watered yet",
    "plantlist.new": "Never watered",
    "plantlist.due": "Needs water",
    "plantlist.overdue": "Overdue",
    "plantlist.group_attention": "Needs water",
    "plantlist.group_ok": "All good",
    "chrome.section_navigation": "Navigation",
    "admin3.refresh_failed": "Refreshing failed. The data shown may be out of date.",
    "sales3.new_total": "{count} new",
    "sales3.was": "Previously {price}",
    "modal2.delete_title_named": 'Delete "{name}"?',
    "modal2.delete_title_generic": "Delete this item?",
    "modal2.delete_irreversible": "This cannot be undone.",
    "modal2.confirm_mismatch": 'That does not match yet. Type "{text}" exactly.',
    "modal2.file_choose": "Choose an image",
    "modal2.file_change": "Choose another image",
    "copy2.fertilizer.organic": "Organic",
    "copy2.fertilizer.synthetic": "Mineral",
    "copy2.fineness.fine": "Fine",
    "copy2.fineness.medium": "Medium",
    "copy2.fineness.coarse": "Coarse",
    "copy2.parts.one": "{count} part",
    "copy2.parts.other": "{count} parts",
    "copy2.search.clear": "Clear search",
    "copy2.select.ok": "OK",
    "menu.snap_keep_photo": "Save snapshots to plant photos",
    "list.loading_more": "Loading more",
    "list.load_more_failed": "Could not load more. Try again.",
    "substrates.picker_title": "Choose substrate",
    "substrates.picker_search": "Search substrates",
    "substrates.picker_copy_hint": "A private copy is created for your plant.",
  },
  ...Object.values(parts),
);

export default messages;
