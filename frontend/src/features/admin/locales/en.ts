export default {
  /* =====================================================


   * Admin


   * ===================================================== */
  "admin.title": "Admin",
  "admin.dashboard.intro": "Tools for managing PlantCare.",
  "admin.scrapers.title": "Scraper status",
  "admin.scrapers.description":
    "Health of the shops that sale offers and plant links are collected from.",
  "admin.scrapers.summary": "{failing} failing, {degraded} degraded, {ok} ok",
  "admin.scrapers.all_ok": "All sources are working.",
  "admin.scrapers.empty": "No sources registered.",
  "admin.scrapers.failing_badge": "{count} scrape sources failing",
  "admin.scrapers.section.sales": "Sale sources",
  "admin.scrapers.section.search": "Plant link search",
  "admin.scrapers.status.ok": "Working",
  "admin.scrapers.status.degraded": "Degraded",
  "admin.scrapers.status.failing": "Failing",
  "admin.scrapers.status.unknown": "Not checked yet",
  "admin.scrapers.strategy": "Method: {strategy}",
  "admin.scrapers.strategy.shopifyJson": "Shopify feed",
  "admin.scrapers.strategy.jsonLd": "Structured data",
  "admin.scrapers.strategy.selector": "Page selectors",
  "admin.scrapers.strategy.heuristic": "Layout detection",
  "admin.scrapers.strategy.api": "API lookup",
  "admin.scrapers.items": "{count} items",
  "admin.scrapers.last_success": "Last success {time}",
  "admin.scrapers.never_succeeded": "Never succeeded",
  "admin.scrapers.failures_in_a_row": "{count} failed checks in a row",
  "admin.scrapers.recheck": "Check now",
  "admin.scrapers.rechecked": "{seller} checked.",

  /* =====================================================


   * Generic Errors


   * ===================================================== */
  "admin.scrapers.issue.images_missing": "Images missing on {affected} of {total} items",
  "admin.scrapers.issue.images_unreachable": "Images do not load ({affected} of {total} checked)",
  "admin.scrapers.issue.old_price_missing": "Old price missing on {affected} of {total} items",
  "admin.scrapers.issue.names_missing": "Name missing on {affected} of {total} items",
  "admin2.reload": "Reload",
  "admin2.back_label": "Back to plants",
  "admin3.recheck_label": "Check now: {seller}",
  "admin3.check_all": "Check all",
  "admin3.check_all_progress": "{done} of {total} checked",
  "admin3.search_note": "Plant link sources are checked on the next search.",
  "admin3.strip_label": "Source status",
  "admin3.chip.failing": "{count} failing",
  "admin3.chip.degraded": "{count} degraded",
  "admin3.chip.ok": "{count} working",
  "admin3.chip.unknown": "{count} not checked",
  "admin3.result.recovered": "Working again, checked at {time}",
  "admin3.result.ok": "Still working, checked at {time}",
  "admin3.result.still_failing": "Still failing, checked at {time}",
  "admin3.result.now_failing": "Now failing, checked at {time}",
  "admin3.result.degraded": "Degraded, checked at {time}",
  "admin3.cause.blocked": "The shop is probably blocking requests.",
  "admin3.cause.timeout": "The shop did not answer in time.",
  "admin3.cause.layout": "The shop's page layout probably changed.",
  "admin3.tech_details": "Technical details",
  "admin3.dashboard.attention": "Needs attention",
  "admin3.dashboard.view_all": "View all sources",
  "admin3.dashboard.nothing": "Nothing needs attention right now.",
  "final2.just_now": "just now",
};
