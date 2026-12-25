import { ref, readonly, Ref } from "vue";

type FlatTranslations = Record<string, string>;
type Loader = () => Promise<FlatTranslations>;

class LocalizationService {
  private translations = new Map<string, FlatTranslations>();
  private loaders = new Map<string, Loader>();
  private loaded = new Set<string>();
  private ongoingLoads = new Map<string, Promise<void>>();

  private readonly storageKey = "pc_locale";
  private readonly fallbackLocale = "en";
  private readonly interpRegex = /\{(\w+)\}/g;

  private _locale = ref<string>(this.initLocale());
  private _loading = ref<boolean>(false);

  constructor() {
    this.t = this.t.bind(this);
  }

  private initLocale(): string {
    return this.readInitialLocale();
  }

  /** Screen readers, hyphenation and spell checking follow `lang`, so set it to the language shown. */
  private applyDocumentLanguage(locale: string): void {
    if (typeof document === "undefined") return;
    const supported = this.translations.has(locale) || this.loaders.has(locale);
    document.documentElement.lang = supported ? locale : this.fallbackLocale;
  }

  private readInitialLocale(): string {
    try {
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem(this.storageKey);
        if (stored) return this.normalizeLocale(stored);
      }
    } catch {
      /* Storage inaccessible */
    }

    return this.detectBrowserLocale() ?? this.fallbackLocale;
  }

  private detectBrowserLocale(): string | null {
    if (typeof navigator === "undefined") return null;
    const languages: string[] = navigator.languages ? [...navigator.languages] : [];
    if (navigator.language) languages.unshift(navigator.language);

    for (const lang of languages) {
      if (lang) return this.normalizeLocale(lang);
    }
    return null;
  }

  protected normalizeLocale(locale: string): string {
    return locale.toLowerCase().split("-")[0];
  }

  get locale(): Ref<string> {
    return readonly(this._locale) as Ref<string>;
  }

  get isLoading(): Ref<boolean> {
    return readonly(this._loading) as Ref<boolean>;
  }

  getLocale(): string {
    return this._locale.value;
  }

  /** The reactive locale changes only after its bundle has loaded, so raw keys never flash. */
  async setLocale(locale: string): Promise<void> {
    const normalized = this.normalizeLocale(locale);
    if (this._locale.value === normalized) return;

    await this.ensureLocaleLoaded(normalized);

    this._locale.value = normalized;
    this.applyDocumentLanguage(normalized);

    try {
      localStorage.setItem(this.storageKey, normalized);
    } catch {
      /* Storage inaccessible */
    }
  }

  registerTranslations(locale: string, translations: FlatTranslations) {
    const normalized = this.normalizeLocale(locale);
    const existing = this.translations.get(normalized) || {};
    this.translations.set(normalized, { ...existing, ...translations });
    this.loaded.add(normalized);
  }

  registerLoader(locale: string, loader: Loader) {
    this.loaders.set(this.normalizeLocale(locale), loader);
  }

  availableLocales(): string[] {
    return Array.from(new Set([...this.translations.keys(), ...this.loaders.keys()]));
  }

  async ensureLocaleLoaded(locale: string): Promise<void> {
    const normalized = this.normalizeLocale(locale);
    if (this.loaded.has(normalized)) return;

    const inflight = this.ongoingLoads.get(normalized);
    if (inflight) return inflight;

    const loader = this.loaders.get(normalized);
    if (!loader) return;

    const loadPromise = (async () => {
      this._loading.value = true;
      try {
        const data = await loader();
        const existing = this.translations.get(normalized) || {};
        this.translations.set(normalized, { ...existing, ...data });
        this.loaded.add(normalized);
      } catch (e) {
        console.error(`[LocalizationService] Load failed: ${normalized}`, e);
      } finally {
        this._loading.value = false;
        this.ongoingLoads.delete(normalized);
      }
    })();

    this.ongoingLoads.set(normalized, loadPromise);
    return loadPromise;
  }

  public async resolveInitialLocale(): Promise<void> {
    const current = this._locale.value;
    await this.ensureLocaleLoaded(current);
    this.applyDocumentLanguage(current);
  }

  private interpolate(text: string, vars?: Record<string, string | number>): string {
    if (!vars) return text;
    return text.replace(this.interpRegex, (match, key) => {
      const val = vars[key];
      return val !== undefined && val !== null ? String(val) : match;
    });
  }

  t(key: string, vars?: Record<string, string | number>, fallback?: string): string {
    const activeLocale = this._locale.value;

    if (!key.includes(".")) {
      return this.interpolate(key, vars);
    }

    const localeMap = this.translations.get(activeLocale);
    let text = localeMap?.[key];

    // Fallback logic: User Locale -> Default (English) -> Provided Fallback -> Raw Key
    if (text === undefined) {
      const fallbackMap = this.translations.get(this.fallbackLocale);
      text = fallbackMap?.[key];
    }

    const result = text ?? fallback ?? key;
    return this.interpolate(result, vars);
  }

  hasKey(locale: string, key: string): boolean {
    return !!this.translations.get(this.normalizeLocale(locale))?.[key];
  }
}

const localizationService = new LocalizationService();
export default localizationService;
