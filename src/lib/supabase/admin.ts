import "server-only"
import { createClient } from "@supabase/supabase-js"

/**
 * Service-role client. Bypasses RLS — only use on the server after the caller
 * has been authorised (checkout validation, Stripe webhook, requireAdmin()).
 */
export function serviceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set")
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    // All service-role calls, including payment and inventory checks, are live.
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
