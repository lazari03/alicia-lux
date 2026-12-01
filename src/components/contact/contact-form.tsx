"use client"

import { useTranslations } from "next-intl"
import { useActionState } from "react"
import { CheckCircle2 } from "lucide-react"
import { sendContact, type ContactState } from "@/lib/contact"

export function ContactForm({ locale, email }: { locale: string; email: string }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContact, null)
  const t = useTranslations("contact")
  const fe = state && !state.ok ? state.fieldErrors ?? {} : {}

  if (state?.ok) {
    return (
      <div role="status" className="grid justify-items-start gap-3 rounded-[4px] bg-surface p-8">
        <CheckCircle2 className="size-7 text-gold-deep" strokeWidth={1.5} />
        <h2 className="font-serif text-3xl">{t("sentTitle")}</h2>
        <p className="text-muted">{t("sentText")}</p>
      </div>
    )
  }

  const err = (name: "name" | "email" | "message") =>
    fe[name] ? <small id={`${name}-error`} className="mt-1 block text-xs text-danger">{t(`errors.${fe[name]}`)}</small> : null
  const aria = (name: "name" | "email" | "message") =>
    fe[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error`, className: "!border-danger" } : {}

  return (
    <form action={action} className="grid gap-4" noValidate={false}>
      <input type="hidden" name="locale" value={locale} />
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>Company<input name="company" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <input name="name" placeholder=" " autoComplete="name" required maxLength={120} {...aria("name")} />
          <span>{t("name")} *</span>
          {err("name")}
        </label>
        <label className="field">
          <input name="email" type="email" inputMode="email" placeholder=" " autoComplete="email" required maxLength={200} {...aria("email")} />
          <span>{t("email")} *</span>
          {err("email")}
        </label>
      </div>
      <label className="field">
        <input name="orderNumber" placeholder=" " maxLength={40} />
        <span>{t("orderNumber")}</span>
      </label>
      <label className="field">
        <textarea name="message" placeholder=" " required minLength={10} maxLength={5000} rows={7} {...aria("message")} />
        <span>{t("message")} *</span>
        {err("message")}
      </label>

      {state && !state.ok && state.error !== "fixFields" && (
        <p role="alert" className="text-sm text-danger">
          {t.rich(`errors.${state.error}`, { email, mail: (c) => <a href={`mailto:${email}`} className="underline underline-offset-4">{c}</a> })}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? t("sending") : t("send")}</button>
        <p className="text-xs text-muted">{t("privacy")}</p>
      </div>
    </form>
  )
}
