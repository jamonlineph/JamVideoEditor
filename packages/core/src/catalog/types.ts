/** Optional facts about an item, for finding and sorting it. */
export interface CatalogExtras {
  /** Shown together in the library (falls back to `category`). */
  group?: string;
  /** Extra search words. */
  tags?: string[];
  /** Other names for the same look, such as the one people know from another app. */
  aliases?: string[];
  /** What must exist before the item can be drawn. */
  needs?: "subjectMask"[];
}

export interface CatalogItem<D = Record<string, unknown>> extends CatalogExtras {
  /** Saved in projects: never rename, remove or reuse one. */
  id: string;
  name: string;
  category: string;
  description?: string;
  data: D;
}
