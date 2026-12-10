import { MapPin, Phone, Mail, Instagram, Facebook, Youtube } from "lucide-react";
import { Link } from '@/routing';
import Image from "next/image";
import logoImg from "../assets/logo.png";
import { useTranslations } from 'next-intl';
import { NAV_LINKS } from "@/lib/nav";
import CookieSettingsLink from "@/components/CookieSettingsLink";

const PHONES = ["+359 888 539 188", "+359 877 377 294"];
const EMAIL = "ssf.varna@gmail.com";
const SOCIALS = [
  { href: "https://www.instagram.com/summersalsafest/", label: "Instagram", icon: Instagram },
  { href: "https://www.facebook.com/SummerSalsaFestVarna/", label: "Facebook", icon: Facebook },
  { href: "https://www.youtube.com/@marialilianova4405", label: "YouTube", icon: Youtube },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 rounded-sm";
const linkClass = `text-sm font-semibold text-slate-700 hover:text-salsa-pink transition-colors ${focusRing}`;
const headingClass = "text-xs font-bold uppercase tracking-[0.16em] text-slate-500 mb-5";

export default function Footer() {
  const t = useTranslations('Footer');
  const tNav = useTranslations('Navbar');
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-white border-t border-salsa-mint font-montserrat">
      <div className="max-w-7xl mx-auto px-4 md:px-6 pt-16 md:pt-20 pb-8">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 lg:grid-cols-[1.4fr_1.3fr_1fr_1.3fr]">

          {/* Brand */}
          <div className="col-span-2 lg:col-span-1 flex flex-col items-start gap-6">
            <Link href="/" className={`inline-block transition-opacity hover:opacity-80 ${focusRing}`}>
              <div className="relative h-24 w-32">
                <Image src={logoImg} alt={t('logoAlt')} fill sizes="128px" className="object-contain object-left" />
              </div>
            </Link>
            <div className="flex gap-2">
              {SOCIALS.map(({ href, label, icon: Icon }) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="w-11 h-11 flex items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-salsa-pink hover:border-salsa-pink hover:text-white transition-colors outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2"
                >
                  <Icon size={19} />
                </a>
              ))}
            </div>
          </div>

          {/* Pages */}
          <nav aria-label={t('navHeading')}>
            <h2 className={headingClass}>{t('navHeading')}</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {NAV_LINKS.map(([href, label]) => (
                <li key={href}><Link href={href} className={linkClass}>{tNav(label)}</Link></li>
              ))}
            </ul>
          </nav>

          {/* Legal */}
          <nav aria-label={t('legalHeading')}>
            <h2 className={headingClass}>{t('legalHeading')}</h2>
            <ul className="flex flex-col gap-3">
              <li><Link href="/privacy" className={linkClass}>{t('legalPrivacy')}</Link></li>
              <li><Link href="/terms" className={linkClass}>{t('legalTerms')}</Link></li>
              <li><Link href="/cookies" className={linkClass}>{t('legalCookies')}</Link></li>
              <li><CookieSettingsLink label={t('cookieSettings')} className={`${linkClass} text-left`} /></li>
            </ul>
          </nav>

          {/* Contact */}
          <div className="col-span-2 sm:col-span-1">
            <h2 className={headingClass}>{t('contactHeading')}</h2>
            <ul className="flex flex-col gap-3">
              {PHONES.map(phone => (
                <li key={phone}>
                  <a href={`tel:${phone.replace(/\s/g, "")}`} className={`inline-flex items-center gap-3 tabular-nums ${linkClass}`}>
                    <Phone size={16} className="text-salsa-pink shrink-0" />{phone}
                  </a>
                </li>
              ))}
              <li>
                <a href={`mailto:${EMAIL}`} className={`inline-flex items-center gap-3 break-all ${linkClass}`}>
                  <Mail size={16} className="text-salsa-pink shrink-0" />{EMAIL}
                </a>
              </li>
              <li className="inline-flex items-center gap-3 text-sm font-semibold text-slate-700">
                <MapPin size={16} className="text-salsa-pink shrink-0" />{t('contactLocation')}
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-14 md:mt-16 pt-6 border-t border-slate-200 text-xs text-slate-500">
          {t('copyright', { year: currentYear })}
        </div>
      </div>
    </footer>
  );
}
