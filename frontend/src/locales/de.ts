const parts = import.meta.glob<Record<string, string>>("../features/*/locales/de.ts", {
  eager: true,
  import: "default",
});

const messages: Record<string, string> = Object.assign(
  {
    /* =====================================================


   * Common / Global


   * ===================================================== */
    "common.yes": "Ja",
    "common.no": "Nein",
    "common.back": "Zurück",
    "label.new": "NEU",
    "label.language": "Sprache",
    "search.placeholder": "Suche...",
    "image.alt": "{name} Bild",

    /* Common actions */
    "action.save": "Speichern",
    "action.upload": "Hochladen",
    "action.back": "Zurück",

    /* Form */
    "form.next": "Weiter",
    "form.add": "Hinzufügen",
    "form.edit": "Änderungen speichern",
    "form.waiting": "Bitte warten...",
    "form.required_field": "Dieses Feld ist erforderlich.",
    "form.required_fields": "Bitte fülle alle erforderlichen Felder aus.",

    /* Toasts */
    "toast.retry": "Erneut versuchen",
    "toast.dismiss": "Schließen",

    /* =====================================================


   * Not Found Page


   * ===================================================== */
    "pageNotFound.title": "Seite nicht gefunden",
    "pageNotFound.message": "Entschuldigung, die gesuchte Seite existiert nicht.",
    "pageNotFound.goHome": "Zur Startseite",

    /* =====================================================


   * Authentication


   * ===================================================== */
    "auth.missing_fields": "Bitte fülle alle Felder aus.",
    "auth.invalid_credentials": "Ungültiger Benutzername oder Passwort",
    "auth.password_mismatch": "Passwörter stimmen nicht überein.",
    "auth.register_success": "Registrierung erfolgreich. Bitte anmelden.",
    "auth.register_failed": "Registrierung fehlgeschlagen.",
    "auth.session_expired": "Sitzung abgelaufen. Du wurdest abgemeldet.",
    "auth.refresh_failed": "Token-Aktualisierung fehlgeschlagen. Abmeldung...",

    /* =====================================================


   * Menu / Navigation


   * ===================================================== */
    "menu.title": "Menü",
    "menu.collapse": "Menü einklappen",
    "menu.expand": "Menü ausklappen",
    "menu.profile": "Profil",
    "menu.dark_mode": "Dunkler Modus",

    /* Tabs */
    "tabs.debug": "Debug",

    /* Segments */
    "segment.all": "Alle",
    "segment.public": "Öffentlich",
    "segment.private": "Persönlich",
    "pullToRefresh.pull": "Ziehen um zu aktualisieren",
    "pullToRefresh.refreshing": "Aktualisiere...",
    "pullToRefresh.loading": "Lädt...",

    /* Plant fields */
    "plant.field.substrate": "Substrat",
    "plant.field.substrate_none": "Nicht festgelegt",
    "plant.image.upload": "Bild hochladen",

    /* Component editing */
    "components.edit.error": "Fehler beim Bearbeiten der Komponente",
    "components.delete.error": "Fehler beim Löschen der Komponente",

    /* Component fields */
    "component.fineness.coarse": "Grob",
    "component.fineness.medium": "Mittel",
    "component.fineness.fine": "Fein",

    /* =====================================================


   * Images


   * ===================================================== */
    "image.label": "Bild",
    "image.date_label": "Datum",
    "image.upload.title": "Bild hochladen",
    "image.upload.for_name": "Bild für {name} hochladen",
    "image.upload.submit": "Hochladen",
    "image.select_error": "Wähle ein Bild aus.",

    /* =====================================================


   * Watering


   * ===================================================== */
    "watering.add.title": "Gießen hinzufügen",
    "watering.edit.title": "Gießen bearbeiten",

    /* =====================================================


   * Overview / More Info


   * ===================================================== */
    "overview.more_details": "Mehr Details",
    "overview.items": "Einträge",
    "overview.no_entries": "Keine Einträge gefunden.",

    /* =====================================================


   * Modals


   * ===================================================== */
    "modal.delete.title": "Löschen",
    "modal.delete": "Löschen",
    "modal.cancel": "Abbrechen",
    "modal.delete.confirm_prefix": "Bist du sicher, dass du",
    "modal.delete.confirm_suffix": "?",

    /* =====================================================


   * Generic Errors


   * ===================================================== */
    "error.fetch_failed": "Fehler beim Abrufen von {resource}.",
    "error.action_failed": "Fehler beim {action} von {resource}.",
    "state.loading": "Wird geladen...",
    "state.error_title": "Etwas ist schiefgelaufen",
    "state.error_message":
      "Das konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.",
    "state.retry": "Erneut versuchen",
    "state.not_found_title": "Das haben wir nicht gefunden",
    "state.not_found_message": "Es wurde vielleicht gelöscht oder ist privat.",
    "state.back_to_list": "Zurück zur Liste",
    "state.no_results_title": 'Keine Treffer für "{query}"',
    "state.no_results_message": "Prüfe die Schreibweise oder lösche die Suche.",
    "state.clear_search": "Suche löschen",
    "state.empty_plants_title": "Noch keine Pflanzen",
    "state.guest_hint": "Melde dich an, um eigene Pflanzen anzulegen.",
    "a11y.refresh": "Aktualisieren",
    "a11y.scroll_top": "Nach oben",
    "a11y.skip_to_content": "Zum Inhalt springen",
    "a11y.logout": "Abmelden",
    "a11y.add": "Hinzufügen",
    "a11y.edit": "Bearbeiten",
    "a11y.delete": "Löschen",
    "a11y.upload_image": "Foto hinzufügen",
    "a11y.close": "Schließen",
    "a11y.back": "Zurück",
    "a11y.menu": "Menü",
    "tabs.sales_new": "{count} neu",
    "common.cancel": "Abbrechen",
    "offline.banner": "Du bist offline. Gespeicherte Daten werden angezeigt.",
    "offline.backOnline": "Wieder online.",
    "shell.section_account": "Konto",
    "shell.section_tools": "Werkzeuge",
    "shell.section_admin": "Verwaltung",
    "shell.section_preferences": "Einstellungen",
    "shell.admin_dashboard": "Admin-Übersicht",
    "shell.admin_scrapers": "Scraper-Status",
    "shell.scrapers_attention": "{count} prüfen",
    "shell.profile": "Profil",
    "shell.reminders": "Erinnerungen",
    "shell.reminders_settings": "Erinnerungseinstellungen",
    "shell.language": "Sprache",
    "shell.appearance": "Darstellung",
    "shell.logout": "Abmelden",
    "shell.menu_label": "Hauptmenü",
    "shell.close_menu": "Menü schließen",
    "shell.not_found_in_app": "Diese Seite gibt es nicht.",
    "admin.no_access": "Dieser Bereich ist nur für Administratoren.",
    "subdetail.components_heading": "Bestandteile",
    "subdetail.public": "Öffentlich",
    "subdetail.parts_value": "{count} Teile",
    "plantdetail.public": "Öffentlich",
    "plantdetail.private": "Privat",
    "image.upload": "Das Bild konnte nicht hochgeladen werden.",
    "toast2.network": "Keine Verbindung. Prüfe dein Netzwerk und versuche es erneut.",
    "toast2.rate_limited": "Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.",
    "toast2.server":
      "Auf dem Server ist ein Problem aufgetreten. Bitte versuche es gleich noch einmal.",
    "toast2.action_failed": "{resource}: Das hat nicht geklappt. Bitte versuche es erneut.",
    "form2.fix_fields": "Bei einigen Feldern fehlt noch etwas.",
    "form2.error_required": "Dieses Feld ist erforderlich.",
    "form2.error_choose": "Bitte wähle eine Option.",
    "form2.error_file": "Bitte wähle eine Datei.",
    "form2.delete_named": "„{name}“ löschen? Das lässt sich nicht rückgängig machen.",
    "form2.delete_generic": "Diesen Eintrag löschen? Das lässt sich nicht rückgängig machen.",
    "form2.discard_title": "Änderungen verwerfen?",
    "form2.discard_message": "Deine Eingaben wurden noch nicht gespeichert.",
    "form2.discard_confirm": "Verwerfen",
    "form2.keep_editing": "Weiter bearbeiten",
    "a11y.show_password": "Passwort anzeigen",
    "a11y.hide_password": "Passwort verbergen",
    "upload2.remove": "Bild entfernen",
    "upload2.error_type": "Bitte wähle ein JPEG- oder PNG-Bild.",
    "upload2.error_size": "Dieses Bild ist größer als {max} MB.",
    "plantlist.watered": "{when} gegossen",
    "plantlist.never": "Noch nie gegossen",
    "plantlist.new": "Noch nie gegossen",
    "plantlist.due": "Zum Gießen",
    "plantlist.overdue": "Überfällig",
    "plantlist.group_attention": "Braucht Wasser",
    "plantlist.group_ok": "Versorgt",
    "chrome.section_navigation": "Navigation",
    "admin3.refresh_failed":
      "Aktualisieren fehlgeschlagen. Die angezeigten Daten sind möglicherweise veraltet.",
    "sales3.new_total": "{count} neu",
    "sales3.was": "Vorher {price}",
    "modal2.delete_title_named": "„{name}“ löschen?",
    "modal2.delete_title_generic": "Diesen Eintrag löschen?",
    "modal2.delete_irreversible": "Das lässt sich nicht rückgängig machen.",
    "modal2.confirm_mismatch": "Das passt noch nicht. Tippe „{text}“ genau so.",
    "modal2.file_choose": "Bild auswählen",
    "modal2.file_change": "Anderes Bild auswählen",
    "copy2.fertilizer.organic": "Organisch",
    "copy2.fertilizer.synthetic": "Mineralisch",
    "copy2.fineness.fine": "Fein",
    "copy2.fineness.medium": "Mittel",
    "copy2.fineness.coarse": "Grob",
    "copy2.parts.one": "{count} Teil",
    "copy2.parts.other": "{count} Teile",
    "copy2.search.clear": "Suche leeren",
    "copy2.select.ok": "OK",
    "menu.snap_keep_photo": "Schnappschüsse in Pflanzenfotos speichern",
    "list.loading_more": "Lade weitere",
    "list.load_more_failed": "Weitere Einträge konnten nicht geladen werden. Erneut versuchen.",
    "substrates.picker_title": "Substrat wählen",
    "substrates.picker_search": "Substrate suchen",
    "substrates.picker_copy_hint": "Für deine Pflanze wird eine private Kopie angelegt.",
  },
  ...Object.values(parts),
);

export default messages;
