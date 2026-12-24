import { cancelPending, expireCheckouts } from "@/lib/checkout-holds"
import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { checkoutSchema, type CheckoutResponse } from "@/lib/checkout"
import { shippingFor, vatPortion } from "@/lib/money"
import { stripe } from "@/lib/stripe"
import { serviceClient } from "@/lib/supabase/admin"
import type { Product, StoreSettings } from "@/lib/types"

export const runtime = "nodejs"

const fail = (status: number, body: Omit<Extract<CheckoutResponse, { ok: false }>, "ok">) =>
  NextResponse.json<CheckoutResponse>({ ok: false, ...body }, { status })

export async function POST(request: Request) {
  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.at(-1)
      // Our schema messages are translation codes; anything else maps to the field name.
      if (issue.path[0] === "customer" && typeof key === "string" && !fieldErrors[key]) fieldErrors[key] = key
    }
    const bagEmpty = parsed.error.issues.some((i) => i.path[0] === "items")
    return fail(400, { error: bagEmpty ? "emptyBag" : "invalid", fieldErrors })
  }
  const { orderId, items, customer } = parsed.data
  const db = serviceClient()

  // Merge duplicate lines, then load live product data.
  const wanted = new Map<string, number>()
  for (const i of items) wanted.set(i.productId, (wanted.get(i.productId) ?? 0) + i.quantity)

  const [{ data: products, error }, { data: settingsRow, error: settingsError }] = await Promise.all([
    db.from("products").select("id,price_ore,stock").in("id", [...wanted.keys()]).eq("active", true),
    db.from("store_settings").select("shipping_fee_ore, free_shipping_over_ore").maybeSingle(),
  ])
  if (error || settingsError || !settingsRow) return fail(500, { error: "loadBag" })

  const byId = new Map((products as Pick<Product, "id" | "price_ore" | "stock">[]).map((p) => [p.id, p]))
  const stock = [...wanted].flatMap(([id, qty]) => {
    const available = byId.get(id)?.stock ?? 0
    return qty > available ? [{ productId: id, available }] : []
  })
  if ([...wanted.values()].some(q => q > 99)) return fail(400, { error: "invalid" })
  if (stock.length) {
    return fail(409, { error: "stock", stock })
  }

  const lines = [...wanted].map(([id, quantity]) => {
    const p = byId.get(id)!
    return {
      product_id: p.id,
      unit_price_ore: p.price_ore,
      quantity,
    }
  })
  const subtotal = lines.reduce((n, l) => n + l.unit_price_ore * l.quantity, 0)
  const settings = settingsRow as StoreSettings
  const shipping = shippingFor(subtotal, settings)
  const total = subtotal + shipping
  const totals = { subtotal, shipping, total, vat: vatPortion(total) }

  const orderFields = {
    email: customer.email,
    first_name: customer.firstName,
    last_name: customer.lastName,
    phone: customer.phone || null,
    address_line1: customer.address1,
    address_line2: customer.address2 || null,
    postal_code: customer.postalCode,
    city: customer.city,
    country: "SE",
    subtotal_ore: subtotal,
    shipping_ore: shipping,
    total_ore: total,
    vat_ore: totals.vat,
  }
  const shippingDetails: Stripe.PaymentIntentCreateParams.Shipping = {
    name: `${customer.firstName} ${customer.lastName}`,
    phone: customer.phone || undefined,
    address: { line1: customer.address1, line2: customer.address2 || undefined, postal_code: customer.postalCode, city: customer.city, country: "SE" },
  }

  let created: string | undefined
  let intentId: string | undefined
  try {
    const payments = stripe().paymentIntents
    // Never edit an already issued intent or its lines in place. A racing
    // confirmation must either win or be cancelled before issuing a replacement.
    if (orderId) {
      const { data: previous, error } = await db.from("orders").select("status, stripe_payment_intent_id")
        .eq("id", orderId).maybeSingle()
      if (error) throw error
      if (previous && previous.status !== "cancelled") {
        if (previous.status !== "pending" || !previous.stripe_payment_intent_id ||
            !await cancelPending(orderId, previous.stripe_payment_intent_id)) {
          return fail(409, { error: "paymentInit" })
        }
      }
    }
    await expireCheckouts()
    const { data: order, error } = await db.from("orders").insert(orderFields).select("id, order_number").single()
    if (error || !order) throw error ?? new Error("Order insert failed")
    created = order.id
    const intent = await payments.create({
      amount: total,
      currency: "sek",
      automatic_payment_methods: { enabled: true },
      receipt_email: customer.email,
      description: `Alicia Lux order #${order.order_number}`,
      shipping: shippingDetails,
      metadata: { order_id: order.id, order_number: String(order.order_number) },
    }, { idempotencyKey: `order-${order.id}` })
    intentId = intent.id
    if (!intent.client_secret || intent.amount !== total || intent.currency !== "sek") throw new Error("Invalid intent")

    const { data: conflict, error: reservationError } = await db.rpc("reserve_checkout", {
      p_order: order.id, p_intent: intent.id, p_lines: lines,
    })
    if (reservationError) throw reservationError
    if (conflict) {
      await payments.cancel(intent.id)
      await db.from("orders").delete().eq("id", order.id).is("stripe_payment_intent_id", null)
      return fail(409, { error: "stock", stock: [conflict] })
    }
    return NextResponse.json<CheckoutResponse>({ ok: true, orderId: order.id, clientSecret: intent.client_secret, totals },
      { headers: { "Cache-Control": "private, no-store" } })
  } catch (e) {
    console.error("Checkout preparation failed", created, e instanceof Error ? e.message : "database error")
    // A timeout might have happened after the reservation committed.
    if (intentId && created) await cancelPending(created, intentId).catch(() => false)
    if (created) await db.from("orders").delete().eq("id", created).is("stripe_payment_intent_id", null)
    return fail(500, { error: (e as { type?: string })?.type === "StripeAuthenticationError" ? "paymentsNotSetUp" : "paymentInit" })
  }
}
