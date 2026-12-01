import type { Metadata } from "next"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { Mail } from "lucide-react"
import { ContactForm } from "@/components/contact/contact-form"
import { supportEmail } from "@/lib/utils"

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "contact" })
  return {
    title: t("title"),
    description: t("intro"),
    alternates: {
      canonical: locale === "en" ? "/en/contact" : "/contact",
      languages: { sv: "/contact", en: "/en/contact", "x-default": "/contact" },
    },
  }
}

export default async function ContactPage({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("contact")
  const email = supportEmail()

  return (
    <div className="container-lux grid gap-12 py-[clamp(44px,8vw,104px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-20">
      <div>
        <p className="eyebrow mb-4">{t("eyebrow")}</p>
        <h1 className="display text-[clamp(42px,6vw,76px)] leading-none">{t("title")}</h1>
        <p className="mt-6 max-w-md leading-[1.8] text-muted">{t("intro")}</p>
        <a href={`mailto:${email}`} className="mt-8 inline-flex items-center gap-3 text-[15px] underline-offset-4 hover:underline">
          <Mail className="size-4 text-gold-deep" strokeWidth={1.5} /> {email}
        </a>
        <p className="mt-3 text-sm text-muted">{t("responseTime")}</p>
      </div>
      <ContactForm locale={locale} email={email} />
    </div>
  )
}
