import "server-only"
import { unstable_cache } from "next/cache"
import { cache } from "react"
import { publicClient } from "./supabase/public"
import type { Locale } from "@/i18n/routing"
import { defaultSpecs } from "./default-specs"
import type { Product, StoreSettings } from "./types"

/** Swaps in English copy on /en, falling back to Swedish when a field is empty. */
export function localize(p: Product, locale: Locale | string): Product {
  const fallback = defaultSpecs(p.slug)
  const specs = p.specs?.length ? p.specs : fallback?.sv ?? []
  const specsEn = p.specs_en?.length ? p.specs_en : p.specs?.length ? [] : fallback?.en ?? []
  if (locale !== "en") return { ...p, specs }
  return {
    ...p,
    name: p.name_en || p.name,
    subtitle: p.subtitle_en || p.subtitle,
    description: p.description_en || p.description,
    features: p.features_en?.length ? p.features_en : p.features,
    specs: specsEn.length ? specsEn : specs,
  }
}

export type SortKey = "featured" | "price-asc" | "price-desc" | "newest"

// Coalesce simultaneous cold starts in this server process. Never retain a
// resolved promise here: expiry and invalidation belong to the Next data cache.
function singleFlight<T>(load: () => Promise<T>) {
  let pending: Promise<T> | undefined
  return () => (pending ??= load().finally(() => { pending = undefined }))
}

const loadProducts = singleFlight(async (): Promise<Product[]> => {
  const db = publicClient()
  const rows: Product[] = []
  // Page in stable order so a larger store never silently loses product pages.
  const pageSize = 500
  for (;;) {
    const { data, error } = await db.from("products")
      .select("id,slug,name,subtitle,description,features,name_en,subtitle_en,description_en,features_en,specs,specs_en,price_ore,compare_at_ore,images,swatch,stock,active,featured,sort_order,created_at,updated_at")
      .eq("active", true)
      .order("sort_order").order("id")
      .range(rows.length, rows.length + pageSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < pageSize) return rows
  }
})

// No visitor-controlled cache keys. Unknown slugs and different locales
// never cause extra database reads. Admin edits and payments expire this tag.
const readProducts = cache(unstable_cache(loadProducts, ["public-products-v2"], {
  revalidate: 900, tags: ["public-products"],
}))

export const listProducts = cache(async (sort: SortKey = "featured", locale: string = "sv"): Promise<Product[]> => {
  const products = (await readProducts()).map(p => localize(p, locale))
  // Stable sorting preserves featured order on ties. Never sort cached rows in place.
  if (sort === "price-asc") products.sort((a, b) => a.price_ore - b.price_ore)
  if (sort === "price-desc") products.sort((a, b) => b.price_ore - a.price_ore)
  if (sort === "newest") products.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  return products
})

export const getProduct = cache(async (slug: string, locale: string = "sv"): Promise<Product | null> => {
  const product = (await readProducts()).find(p => p.slug === slug)
  return product ? localize(product, locale) : null
})

// Display estimate only. The payment route independently validates shipping.
export const getSettings = cache(unstable_cache(singleFlight(async (): Promise<StoreSettings> => {
  const { data, error } = await publicClient().from("store_settings")
    .select("shipping_fee_ore, free_shipping_over_ore").single()
  if (error) throw error
  return data
}), ["shipping-estimate-v1"], { revalidate: 900, tags: ["shipping-estimate"] }))
