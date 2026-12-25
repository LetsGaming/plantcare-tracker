export default {
  /* =====================================================


   * Admin


   * ===================================================== */
  "admin.title": "Admin",
  "admin.dashboard.intro": "Werkzeuge zur Verwaltung von PlantCare.",
  "admin.scrapers.title": "Scraper-Status",
  "admin.scrapers.description":
    "Zustand der Shops, aus denen Angebote und Pflanzenlinks gesammelt werden.",
  "admin.scrapers.summary": "{failing} fehlerhaft, {degraded} eingeschränkt, {ok} in Ordnung",
  "admin.scrapers.all_ok": "Alle Quellen funktionieren.",
  "admin.scrapers.empty": "Keine Quellen registriert.",
  "admin.scrapers.failing_badge": "{count} Scraper-Quellen fehlerhaft",
  "admin.scrapers.section.sales": "Angebotsquellen",
  "admin.scrapers.section.search": "Pflanzenlink-Suche",
  "admin.scrapers.status.ok": "Funktioniert",
  "admin.scrapers.status.degraded": "Eingeschränkt",
  "admin.scrapers.status.failing": "Fehlerhaft",
  "admin.scrapers.status.unknown": "Noch nicht geprüft",
  "admin.scrapers.strategy": "Methode: {strategy}",
  "admin.scrapers.strategy.shopifyJson": "Shopify-Feed",
  "admin.scrapers.strategy.jsonLd": "Strukturierte Daten",
  "admin.scrapers.strategy.selector": "Seiten-Selektoren",
  "admin.scrapers.strategy.heuristic": "Layout-Erkennung",
  "admin.scrapers.strategy.api": "API-Abfrage",
  "admin.scrapers.items": "{count} Artikel",
  "admin.scrapers.last_success": "Letzter Erfolg {time}",
  "admin.scrapers.never_succeeded": "Noch nie erfolgreich",
  "admin.scrapers.failures_in_a_row": "{count} fehlgeschlagene Prüfungen in Folge",
  "admin.scrapers.recheck": "Jetzt prüfen",
  "admin.scrapers.rechecked": "{seller} geprüft.",

  /* =====================================================


   * Generic Errors


   * ===================================================== */
  "admin.scrapers.issue.images_missing": "Bilder fehlen bei {affected} von {total} Artikeln",
  "admin.scrapers.issue.images_unreachable": "Bilder laden nicht ({affected} von {total} geprüft)",
  "admin.scrapers.issue.old_price_missing": "Alter Preis fehlt bei {affected} von {total} Artikeln",
  "admin.scrapers.issue.names_missing": "Name fehlt bei {affected} von {total} Artikeln",
  "admin2.reload": "Neu laden",
  "admin2.back_label": "Zurück zu den Pflanzen",
  "admin3.recheck_label": "Jetzt prüfen: {seller}",
  "admin3.check_all": "Alle prüfen",
  "admin3.check_all_progress": "{done} von {total} geprüft",
  "admin3.search_note": "Pflanzenlink-Quellen werden bei der nächsten Suche geprüft.",
  "admin3.strip_label": "Status der Quellen",
  "admin3.chip.failing": "{count} fehlerhaft",
  "admin3.chip.degraded": "{count} eingeschränkt",
  "admin3.chip.ok": "{count} in Ordnung",
  "admin3.chip.unknown": "{count} ungeprüft",
  "admin3.result.recovered": "Wieder in Ordnung, geprüft um {time}",
  "admin3.result.ok": "Weiterhin in Ordnung, geprüft um {time}",
  "admin3.result.still_failing": "Weiterhin fehlerhaft, geprüft um {time}",
  "admin3.result.now_failing": "Jetzt fehlerhaft, geprüft um {time}",
  "admin3.result.degraded": "Eingeschränkt, geprüft um {time}",
  "admin3.cause.blocked": "Der Shop blockiert vermutlich Abrufe.",
  "admin3.cause.timeout": "Der Shop hat nicht rechtzeitig geantwortet.",
  "admin3.cause.layout": "Der Seitenaufbau des Shops hat sich vermutlich geändert.",
  "admin3.tech_details": "Technische Details",
  "admin3.dashboard.attention": "Braucht Aufmerksamkeit",
  "admin3.dashboard.view_all": "Alle Quellen ansehen",
  "admin3.dashboard.nothing": "Aktuell braucht nichts Aufmerksamkeit.",
  "final2.just_now": "gerade eben",
};
