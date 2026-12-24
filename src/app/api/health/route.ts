// Container liveness must not render the storefront or contact Supabase.
export const dynamic = "force-dynamic"

export function GET() {
  return new Response("ok", { headers: { "Cache-Control": "no-store" } })
}
