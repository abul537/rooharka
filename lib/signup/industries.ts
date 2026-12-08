/**
 * The industries a new store owner picks from on the sign-up form. The key is what is saved (it never changes, so
 * reports stay correct if a label is reworded); the label is what people see. "Other" is deliberately last.
 */
export const INDUSTRIES = [
  { key: 'art-crafts', label: 'Art & Crafts' },
  { key: 'automobile', label: 'Automobile (Cars & Vehicles)' },
  { key: 'beauty', label: 'Beauty & Personal Care' },
  { key: 'books', label: 'Books & Magazines' },
  { key: 'clothing', label: 'Clothing & Apparel' },
  { key: 'computers', label: 'Computer & Accessories' },
  { key: 'digital', label: 'Digital Products' },
  { key: 'electronics', label: 'Electronics & Gadgets' },
  { key: 'food', label: 'Food & Restaurants' },
  { key: 'gifts', label: 'Gifts & Specialty' },
  { key: 'grocery', label: 'Grocery & Households' },
  { key: 'home', label: 'Home & Furniture' },
  { key: 'industrial', label: 'Industrial Equipment' },
  { key: 'jewelry', label: 'Jewelry & Watches' },
  { key: 'kids', label: 'Kids & Toys' },
  { key: 'health', label: 'Medicine & Healthcare' },
  { key: 'mobiles', label: 'Mobile Phones & Accessories' },
  { key: 'shoes', label: 'Shoes & Footwear' },
  { key: 'sports', label: 'Sports' },
  { key: 'stationery', label: 'Stationery & Office Supplies' },
  { key: 'other', label: 'Other' },
] as const

export type IndustryKey = (typeof INDUSTRIES)[number]['key']
const BY_KEY: ReadonlyMap<string, string> = new Map(INDUSTRIES.map((i) => [i.key, i.label]))
export const isIndustry = (k: string): k is IndustryKey => BY_KEY.has(k)
/** The label for a saved key; an unknown or empty key shows as "—" (never crashes a page). */
export const industryLabel = (k: string | null | undefined) => (k && BY_KEY.get(k)) || '—'
