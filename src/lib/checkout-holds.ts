import "server-only"
import { stripe } from "./stripe"
import { serviceClient } from "./supabase/admin"

/** An expired timer alone never proves the buyer can no longer pay. */
export async function cancelPending(id: string, intentId: string) {
  const api = stripe().paymentIntents
  let intent = await api.retrieve(intentId)
  if (intent.metadata.order_id !== id) return false
  if (["requires_payment_method", "requires_confirmation", "requires_action"].includes(intent.status)) {
    intent = await api.cancel(intentId, {}, { idempotencyKey: "release-" + id })
  }
  if (intent.status !== "canceled") return false
  const { error, data } = await serviceClient().from("orders")
    .update({ status: "cancelled", hold_until: null })
    .eq("id", id).eq("status", "pending").eq("stripe_payment_intent_id", intentId)
    .select("id").maybeSingle()
  if (error) throw error
  return !!data
}

// Reap a bounded batch on checkout. A processing payment retains its hold.
// Rotate unresolved rows so they cannot block later expirations.
export async function expireCheckouts() {
  const db = serviceClient()
  const { data, error } = await db.from("orders").select("id, stripe_payment_intent_id")
    .eq("status", "pending").lte("hold_until", new Date().toISOString())
    .order("hold_until").limit(5)
  if (error) throw error
  await Promise.all((data ?? []).map(async row => {
    try {
      if (await cancelPending(row.id, row.stripe_payment_intent_id)) return
    } catch {
      console.error("Checkout cancellation deferred", row.id)
    }
    await db.from("orders").update({ hold_until: new Date(Date.now() + 60000).toISOString() })
      .eq("id", row.id).eq("status", "pending")
  }))
}
