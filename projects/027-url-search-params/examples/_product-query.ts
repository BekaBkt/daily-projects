// The schema shared by 03, 04 and 05: a product list's filters.
import { field, flag, int, list, oneOf, text, type StateOf } from "./_params";

export const productFields = {
  q: field(text, ""),
  page: field(int({ min: 1, max: 500 }), 1),
  sort: field(oneOf(["relevance", "price-asc", "price-desc"]), "relevance"),
  tag: field(list, [] as string[]),
  inStock: field(flag, false),
};

export type ProductQuery = StateOf<typeof productFields>;
