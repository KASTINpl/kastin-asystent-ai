import type { repository } from "./store.ts";
import type { Classifier, EnginePlugin } from "./extensions.ts";
import type { sourceReader } from "./sources.mjs";
export type Store = ReturnType<typeof repository>;
export type Catalog = Record<
  string,
  {
    id: string;
    name: string;
    topics: Array<{
      title: string;
      source: string;
      terms: string[];
      answer?: string;
      fields?: string[];
    }>;
  }
>;
export interface Options {
  store: Store;
  base: Catalog;
  model?: Classifier | null;
  plugins?: EnginePlugin[];
  root?: string;
  dailyLimit?: number;
  sources?: ReturnType<typeof sourceReader>;
  pages?: Map<string, Map<string, string>>;
  custom?: boolean;
}
