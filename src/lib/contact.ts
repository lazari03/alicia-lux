"use server"

import { headers } from "next/headers"
import { z } from "zod"
import { supportEmail } from "./utils"

export type ContactState =
  | null
  | { ok: true }
  | { ok: false; error: "fixFields" | "rateLimited" | "unavailable" | "failed"; fieldErrors?: Partial<Record<"name" | "email" | "message", string>> }

const schema = z.object({
  name: z.string().trim().min(1, "required").max(120, "tooLong"),
  email: z.email("email").max(200, "tooLong"),
  orderNumber: z.string().trim().max(40).optional(),
  message: z.string().trim().min(10, "tooShort").max(5000, "tooLong"),
})

// Best-effort per-IP limit (single instance): 5 messages per 10 minutes.
const WINDOW_MS = 10 * 60 * 1000
const hits = new Map<string, number[]>()
function limited(ip: string) {
  const now = Date.now()
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
  if (recent.length >= 5) return true
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 5000) hits.clear()
  return false
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export async function sendContact(_: ContactState, form: FormData): Promise<ContactState> {
  // Honeypot: bots fill every field. Pretend success.
  if (String(form.get("company") ?? "")) return { ok: true }

  const parsed = schema.safeParse(Object.fromEntries(form))
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    parsed.error.issues.forEach((i) => (fieldErrors[String(i.path[0])] ??= i.message))
    return { ok: false, error: "fixFields", fieldErrors }
  }

  const h = await headers()
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown"
  if (limited(ip)) return { ok: false, error: "rateLimited" }

  const key = process.env.RESEND_API_KEY
  if (!key) {
    console.error("contact: RESEND_API_KEY is not set")
    return { ok: false, error: "unavailable" }
  }

  const { name, email, orderNumber, message } = parsed.data
  const to = supportEmail()
  const from = process.env.CONTACT_FROM_EMAIL || `Alicia Lux <${to}>`
  const locale = form.get("locale") === "en" ? "en" : "sv"
  const subject = `Kontakt: ${name}${orderNumber ? ` · order ${orderNumber}` : ""}`.replace(/[\r\n]+/g, " ")
  const text = [`Namn: ${name}`, `E-post: ${email}`, ...(orderNumber ? [`Order: ${orderNumber}`] : []), `Språk: ${locale}`, "", message].join("\n")
  const html = `<p><b>Namn:</b> ${esc(name)}<br><b>E-post:</b> ${esc(email)}${orderNumber ? `<br><b>Order:</b> ${esc(orderNumber)}` : ""}<br><b>Språk:</b> ${locale}</p><p style="white-space:pre-wrap">${esc(message)}</p>`

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], reply_to: email, subject, text, html }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      console.error("contact: Resend", res.status, await res.text().catch(() => ""))
      return { ok: false, error: "failed" }
    }
  } catch (e) {
    console.error("contact: send failed", e)
    return { ok: false, error: "failed" }
  }
  return { ok: true }
}
