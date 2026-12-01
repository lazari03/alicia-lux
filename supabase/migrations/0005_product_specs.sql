-- Product specifications (measurements, materials, interior). One entry per
-- line: "# Section" starts a group, "Label: Value" is a row. specs is Swedish,
-- specs_en English (falls back to Swedish when empty).
-- Source: manufacturer specification for the Signature Organizer.

set client_min_messages = warning;

alter table public.products add column if not exists specs    text[] not null default '{}';
alter table public.products add column if not exists specs_en text[] not null default '{}';

-- Fill in the Signature Organizer finishes — only where no specs were entered
-- in the admin yet, so re-running never overwrites edits.
update public.products set
  specs = array[
    '# Mått',
    'Yttermått (stängd): 35 × 25 × 14 cm (L × B × H)',
    'Höjd med öppet lock: ca 38 cm',
    'Spegel: 31 × 21 cm',
    'Sminkfack, djup: 7 cm',
    'Lådor, djup: ca 3,5 cm vardera',
    '# Material',
    'Utsida: PU-läder av hög kvalitet',
    'Stomme: MDF',
    'Beslag: Guldfärgat frontlås, rund dragring i metall och lockstöd',
    'Foder: I samma ton som utsidan',
    '# Spegel & belysning',
    'Ljus: Integrerad LED-ram, 4000–4500 K (neutralvitt)',
    'Reglage: Touchknapp',
    'Ström: Uppladdningsbar',
    '# Insida',
    'Sminkfack: Avdelare, öppen förvaring och separat plats för borstar – tvättbart, vattenavvisande PU-läder',
    'Mellersta lådan: Slät, plan botten i PU-läder',
    'Nedersta lådan: Sammetsklädd, med fack för halsband, armband och ringar'
  ],
  specs_en = array[
    '# Dimensions',
    'Outer size (closed): 35 × 25 × 14 cm (L × W × H)',
    'Height with lid open: approx. 38 cm',
    'Mirror: 31 × 21 cm',
    'Makeup compartment depth: 7 cm',
    'Drawer depth: approx. 3.5 cm each',
    '# Materials',
    'Exterior: Premium PU leather',
    'Frame: MDF',
    'Hardware: Gold-tone front clasp, round metal pull ring and lid support arms',
    'Lining: Matched to the exterior',
    '# Mirror & lighting',
    'Light: Integrated LED frame, 4000–4500 K (neutral white)',
    'Control: Touch switch',
    'Power: Rechargeable',
    '# Interior',
    'Makeup compartment: Divider, open storage and a dedicated brush section – wipe-clean, water-resistant PU leather',
    'Middle drawer: Smooth, flat PU leather base',
    'Bottom drawer: Velvet-lined, with compartments for necklaces, bracelets and rings'
  ]
where slug in ('signature-organizer-coffee-brown', 'signature-organizer-champagne', 'signature-organizer-noir')
  and specs = '{}';

grant all on public.products to service_role;
