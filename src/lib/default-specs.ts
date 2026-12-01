/**
 * Manufacturer specifications for the Signature Organizer (all finishes).
 * Shown when a product has no specs saved in the database yet; the admin
 * "Specifikationer" fields override these once filled in.
 * Keep in sync with supabase/migrations/0005_product_specs.sql.
 */
const SIGNATURE_SV = [
  "# Mått",
  "Yttermått (stängd): 35 × 25 × 14 cm (L × B × H)",
  "Höjd med öppet lock: ca 38 cm",
  "Spegel: 31 × 21 cm",
  "Sminkfack, djup: 7 cm",
  "Lådor, djup: ca 3,5 cm vardera",
  "# Material",
  "Utsida: PU-läder av hög kvalitet",
  "Stomme: MDF",
  "Beslag: Guldfärgat frontlås, rund dragring i metall och lockstöd",
  "Foder: I samma ton som utsidan",
  "# Spegel & belysning",
  "Ljus: Integrerad LED-ram, 4000–4500 K (neutralvitt)",
  "Reglage: Touchknapp",
  "Ström: Uppladdningsbar",
  "# Insida",
  "Sminkfack: Avdelare, öppen förvaring och separat plats för borstar – tvättbart, vattenavvisande PU-läder",
  "Mellersta lådan: Slät, plan botten i PU-läder",
  "Nedersta lådan: Sammetsklädd, med fack för halsband, armband och ringar",
]

const SIGNATURE_EN = [
  "# Dimensions",
  "Outer size (closed): 35 × 25 × 14 cm (L × W × H)",
  "Height with lid open: approx. 38 cm",
  "Mirror: 31 × 21 cm",
  "Makeup compartment depth: 7 cm",
  "Drawer depth: approx. 3.5 cm each",
  "# Materials",
  "Exterior: Premium PU leather",
  "Frame: MDF",
  "Hardware: Gold-tone front clasp, round metal pull ring and lid support arms",
  "Lining: Matched to the exterior",
  "# Mirror & lighting",
  "Light: Integrated LED frame, 4000–4500 K (neutral white)",
  "Control: Touch switch",
  "Power: Rechargeable",
  "# Interior",
  "Makeup compartment: Divider, open storage and a dedicated brush section – wipe-clean, water-resistant PU leather",
  "Middle drawer: Smooth, flat PU leather base",
  "Bottom drawer: Velvet-lined, with compartments for necklaces, bracelets and rings",
]

const BY_SLUG: Record<string, { sv: string[]; en: string[] }> = {
  "signature-organizer-coffee-brown": { sv: SIGNATURE_SV, en: SIGNATURE_EN },
  "signature-organizer-champagne": { sv: SIGNATURE_SV, en: SIGNATURE_EN },
  "signature-organizer-noir": { sv: SIGNATURE_SV, en: SIGNATURE_EN },
}

export const defaultSpecs = (slug: string) => BY_SLUG[slug]
