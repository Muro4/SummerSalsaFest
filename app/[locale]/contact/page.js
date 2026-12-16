"use client";
import { useState, useEffect } from "react";
import Image from "next/image";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Button from "@/components/Button";
import { legalLinks } from "@/components/legal/legalLinks";
import { Mail, Phone, Send, CheckCircle, ShieldCheck, Facebook, Instagram, Youtube, ArrowUpRight, AlertCircle } from "lucide-react";
import { useTranslations } from 'next-intl';
import { appCheckHeaders } from "@/lib/firebase";

const CARD = "bg-white rounded-[2rem] sm:rounded-[2.5rem] ring-1 ring-slate-900/5 shadow-[0_30px_70px_-40px_rgba(15,23,42,0.35)]";
const LABEL = "block text-xs font-bold uppercase tracking-[0.12em] text-slate-600";
const FIELD = "w-full rounded-2xl border bg-white px-4 text-base font-medium text-slate-900 placeholder:text-slate-400 outline-none transition-[border-color,box-shadow] focus:ring-4";
const FIELD_OK = "border-slate-200 focus:border-slate-900 focus:ring-slate-900/5";
const FIELD_ERR = "border-red-400 focus:border-red-500 focus:ring-red-500/10";

export default function ContactPage() {
  const t = useTranslations('Contact');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState(null);

  const [cooldown, setCooldown] = useState(0);
  const [emailError, setEmailError] = useState("");

  const [captchaAuth, setCaptchaAuth] = useState({ num1: 0, num2: 0 });
  const [userCaptcha, setUserCaptcha] = useState("");
  const [captchaError, setCaptchaError] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    category: "Tickets",
    message: ""
  });

  const [customSubject, setCustomSubject] = useState("");
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const categories = [
    { id: "Tickets", label: t('catTickets') },
    { id: "Workshops", label: t('catWorkshops') },
    { id: "Media", label: t('catMedia') },
    { id: "Other", label: t('catOther') }
  ];

  const contactLinks = [
    { name: "ssf.varna@gmail.com", sub: t('subEmail'), icon: Mail, url: "mailto:ssf.varna@gmail.com" },
    { name: "+359 888 539 188", sub: t('subCall'), icon: Phone, url: "tel:+359888539188" },
    { name: "+359 877 377 294", sub: t('subCall'), icon: Phone, url: "tel:+359877377294" }
  ];

  const mainSocials = [
    { name: "Facebook", icon: Facebook, url: "https://www.facebook.com/SummerSalsaFestVarna/" },
    { name: "Instagram", icon: Instagram, url: "https://www.instagram.com/summersalsafest/" },
    { name: "YouTube", icon: Youtube, url: "https://www.youtube.com/@marialilianova4405" }
  ];

  const generateCaptcha = () => {
    setCaptchaAuth({
      num1: Math.floor(Math.random() * 10) + 1,
      num2: Math.floor(Math.random() * 10) + 1
    });
    setUserCaptcha("");
  };

  useEffect(() => { generateCaptcha(); }, []);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (name === "email" && emailError) {
      if (emailRegex.test(value.trim()) || value === "") setEmailError("");
    }
  };

  const handleEmailBlur = (e) => {
    const val = e.target.value.trim();
    if (val !== "" && !emailRegex.test(val)) setEmailError(t('errEmail'));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cooldown > 0) return setError(t('errSpam', { cooldown }));
    if (!formData.name.trim() || !formData.email.trim() || !formData.message.trim()) return setError(t('errEmpty'));
    if (formData.category === "Other" && !customSubject.trim()) return setError(t('errSubject'));
    if (!emailRegex.test(formData.email.trim())) return setEmailError(t('errEmail'));
    if (parseInt(userCaptcha) !== captchaAuth.num1 + captchaAuth.num2) {
      setCaptchaError(t('errCaptcha'));
      return generateCaptcha();
    }

    setIsSubmitting(true);
    setError(null);
    setEmailError("");
    setCaptchaError("");

    try {
      const finalSubject = formData.category === "Other" ? customSubject.trim() : formData.category;
      // Public endpoint: no login needed, throttled per visitor on the server.
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await appCheckHeaders()) },
        body: JSON.stringify({
          name: formData.name.trim(),
          email: formData.email.trim(),
          category: formData.category,
          subject: finalSubject,
          message: formData.message.trim(),
        }),
      });
      if (response.status === 429) { setError(t('errRateLimited')); return; }
      if (!response.ok) throw new Error(`contact ${response.status}`);

      setIsSent(true);
      setCooldown(60);
      setFormData({ name: "", email: "", category: "Tickets", message: "" });
      setCustomSubject("");
      generateCaptcha();
    } catch (err) {
      console.error("Failed to send message:", err);
      setError(t('errFail'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-salsa-white font-montserrat flex flex-col">
      <Navbar />

      <section className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 pt-32 md:pt-40 pb-20 md:pb-28">
        <header className="mb-6 lg:mb-8">
          <h1 className="font-bebas text-5xl sm:text-6xl md:text-7xl leading-[0.95] tracking-wide uppercase text-slate-900">
            {t('pageTitle')}
          </h1>
          <p className="mt-5 max-w-xl text-lg md:text-xl leading-relaxed text-slate-600 text-pretty">
            {t('pageDesc')}
          </p>
        </header>

        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 lg:items-end">

          {/* LEFT: the organizers, standing on the card with the ways to reach us */}
          <div className="lg:col-span-5 flex flex-col">
            <figure className="relative z-10 flex justify-center -mb-8 sm:-mb-10 pointer-events-none">
              <Image
                src="/images/organizers.png"
                alt={t('organizersAlt')}
                width={622}
                height={580}
                sizes="(max-width: 640px) 275px, 400px"
                priority
                className="h-64 sm:h-80 lg:h-[22rem] w-auto object-contain drop-shadow-xl"
              />
              <figcaption className="absolute left-1/2 -translate-x-1/2 bottom-14 sm:bottom-16 inline-flex whitespace-nowrap items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-slate-900 shadow-[0_10px_24px_-12px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-salsa-mint" />
                {t('organizersTag')}
              </figcaption>
            </figure>

            <div className={`${CARD} relative z-20 p-3 sm:p-4`}>
              <ul className="divide-y divide-slate-100">
                {contactLinks.map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      className="group flex items-center gap-4 rounded-2xl px-3 sm:px-4 py-4 transition-colors hover:bg-slate-50 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
                    >
                      <span className="grid w-11 h-11 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700">
                        <link.icon size={20} aria-hidden="true" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block truncate text-base sm:text-lg font-bold text-slate-900">{link.name}</span>
                        <span className="mt-0.5 block text-sm text-slate-500">{link.sub}</span>
                      </span>
                      <ArrowUpRight size={20} aria-hidden="true" className="shrink-0 text-slate-300 transition-[color,translate] duration-300 group-hover:text-slate-900 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </a>
                  </li>
                ))}
              </ul>

              <div className="mt-2 flex justify-center gap-3 border-t border-slate-100 pt-5 pb-3">
                {mainSocials.map((social) => (
                  <a
                    key={social.name}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.name}
                    className="grid w-12 h-12 place-items-center rounded-full bg-white text-slate-600 ring-1 ring-slate-200 transition-colors hover:bg-slate-900 hover:text-white hover:ring-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink"
                  >
                    <social.icon size={20} aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: the form */}
          <div className="lg:col-span-7">
            <div className={`${CARD} relative z-20 p-6 sm:p-8 md:p-10`}>
              {isSent ? (
                <div role="status" className="py-12 sm:py-20 flex flex-col items-center text-center animate-in fade-in zoom-in-95 duration-500">
                  <span className="mb-6 grid w-16 h-16 sm:w-20 sm:h-20 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle size={36} aria-hidden="true" />
                  </span>
                  <h2 className="font-bebas text-4xl sm:text-5xl leading-none tracking-wide text-slate-900">{t('successTitle')}</h2>
                  <p className="mt-3 max-w-sm text-base text-slate-600">{t('successDesc')}</p>
                  <Button onClick={() => setIsSent(false)} variant="secondary" className="mt-8">{t('sendAnother')}</Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">

                  {error && (
                    <p role="alert" className="flex items-start gap-2.5 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 ring-1 ring-red-100">
                      <AlertCircle size={18} aria-hidden="true" className="mt-0.5 shrink-0" /> {error}
                    </p>
                  )}

                  <div className="grid md:grid-cols-2 gap-6">
                    <div className="flex flex-col gap-2">
                      <label htmlFor="contact-name" className={LABEL}>{t('nameLabel')}</label>
                      <input
                        id="contact-name"
                        required
                        name="name"
                        type="text"
                        maxLength={50}
                        autoComplete="name"
                        autoCapitalize="words"
                        spellCheck="false"
                        value={formData.name}
                        onChange={handleInputChange}
                        placeholder={t('namePlaceholder')}
                        className={`${FIELD} ${FIELD_OK} h-13`}
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <label htmlFor="contact-email" className={LABEL}>{t('emailLabel')}</label>
                      <input
                        id="contact-email"
                        required
                        name="email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        maxLength={100}
                        value={formData.email}
                        onChange={handleInputChange}
                        onBlur={handleEmailBlur}
                        placeholder={t('emailPlaceholder')}
                        aria-invalid={!!emailError || undefined}
                        aria-describedby={emailError ? "contact-email-error" : undefined}
                        className={`${FIELD} ${emailError ? FIELD_ERR : FIELD_OK} h-13`}
                      />
                      {emailError && (
                        <p id="contact-email-error" className="text-sm font-medium text-red-600 animate-in fade-in slide-in-from-top-1">{emailError}</p>
                      )}
                    </div>
                  </div>

                  <fieldset className="flex flex-col gap-2">
                    <legend className={`${LABEL} mb-2`}>{t('catLabel')}</legend>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                      {categories.map((cat) => {
                        const checked = formData.category === cat.id;
                        return (
                          <label
                            key={cat.id}
                            className={`relative flex min-h-12 cursor-pointer items-center justify-center rounded-2xl px-2 text-center text-xs font-bold uppercase tracking-[0.1em] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-salsa-pink has-[:focus-visible]:ring-offset-2 ${
                              checked ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 hover:ring-slate-300"
                            }`}
                          >
                            <input
                              type="radio"
                              name="category"
                              value={cat.id}
                              checked={checked}
                              onChange={() => setFormData(prev => ({ ...prev, category: cat.id }))}
                              className="sr-only"
                            />
                            {cat.label}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {formData.category === "Other" && (
                    <div className="flex flex-col gap-2 animate-in fade-in slide-in-from-top-2 duration-300">
                      <label htmlFor="contact-subject" className={LABEL}>{t('subLabel')}</label>
                      <input
                        id="contact-subject"
                        required
                        type="text"
                        maxLength={50}
                        autoCapitalize="sentences"
                        value={customSubject}
                        onChange={(e) => setCustomSubject(e.target.value)}
                        placeholder={t('subPlaceholder')}
                        className={`${FIELD} ${FIELD_OK} h-13`}
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <div className="flex items-end justify-between gap-4">
                      <label htmlFor="contact-message" className={LABEL}>{t('msgLabel')}</label>
                      <span aria-live="polite" className={`text-xs font-semibold tabular-nums ${formData.message.length >= 500 ? 'text-red-600' : 'text-slate-500'}`}>
                        {formData.message.length} / 500
                      </span>
                    </div>
                    <textarea
                      id="contact-message"
                      required
                      name="message"
                      rows="5"
                      maxLength={500}
                      autoCapitalize="sentences"
                      value={formData.message}
                      onChange={handleInputChange}
                      placeholder={t('msgPlaceholder')}
                      className={`${FIELD} ${FIELD_OK} py-3.5 min-h-[140px] max-h-[260px] resize-y leading-relaxed`}
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4 sm:p-5 ring-1 ring-slate-200/70">
                    <div className="flex items-center gap-3">
                      <ShieldCheck size={24} aria-hidden="true" className="shrink-0 text-slate-400" />
                      <div>
                        <label htmlFor="contact-captcha" className="block text-sm font-bold text-slate-900">
                          {t('captchaLabel', { num1: captchaAuth.num1, num2: captchaAuth.num2 })}
                        </label>
                        <p className="text-sm text-slate-500">{t('securityCheck')}</p>
                      </div>
                    </div>
                    <div className="w-full sm:w-auto">
                      <input
                        id="contact-captcha"
                        required
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={3}
                        autoComplete="off"
                        value={userCaptcha}
                        onChange={(e) => {
                          setUserCaptcha(e.target.value);
                          if (captchaError) setCaptchaError("");
                        }}
                        placeholder={t('captchaPlaceholder')}
                        aria-invalid={!!captchaError || undefined}
                        aria-describedby={captchaError ? "contact-captcha-error" : undefined}
                        className={`${FIELD} ${captchaError ? FIELD_ERR : FIELD_OK} h-12 sm:w-32 text-center font-bold`}
                      />
                      {captchaError && (
                        <p id="contact-captcha-error" className="mt-2 text-sm font-medium text-red-600 sm:text-center animate-in fade-in slide-in-from-top-1">{captchaError}</p>
                      )}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    icon={Send}
                    isLoading={isSubmitting}
                    disabled={isSubmitting || !!emailError || cooldown > 0}
                    className="w-full whitespace-normal"
                  >
                    {cooldown > 0 ? t('waitBtn', { cooldown }) : t('sendBtn')}
                  </Button>
                  <p className="text-center text-xs leading-relaxed text-slate-500">
                    {t.rich('privacyNotice', legalLinks)}
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
