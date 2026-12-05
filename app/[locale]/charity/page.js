import { pageMetadata } from "@/lib/metadata";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Button from "@/components/Button";
import PageHeader from "@/components/ui/PageHeader";
import { useTranslations } from 'next-intl';
import { Heart, ArrowUpRight, Landmark, Info } from "lucide-react";

export const generateMetadata = pageMetadata("charity");

const FIESTA_EVENT = "https://fb.me/e/a1P1mLeae";
const CARD = "rounded-3xl bg-white ring-1 ring-slate-900/5 shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)]";

export default function CharityPage() {
  const t = useTranslations('Charity');
  const causes = t.raw('causes');

  const fiestaButton = (
    <Button
      href={FIESTA_EVENT}
      target="_blank"
      rel="noopener noreferrer"
      variant="primary"
      size="lg"
      icon={ArrowUpRight}
      iconPosition="right"
      className="!whitespace-normal text-center max-w-full"
    >
      {t('beachFiestaBanner')}
    </Button>
  );

  return (
    <main className="min-h-screen flex flex-col bg-salsa-white font-montserrat">
      <Navbar />

      <PageHeader display title={t('title')} lede={t('p1')}>
        {fiestaButton}
      </PageHeader>

      {/* THE STORY: a full-width tinted band that sets it apart from the header and the list */}
      <section aria-labelledby="story-title" className="bg-[#fdecf4] py-14 md:py-20">
        <div className="max-w-6xl mx-auto px-4 md:px-6 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-6 lg:gap-16 items-start">
          <h2 id="story-title" className="flex items-start gap-3 font-bebas text-4xl md:text-5xl leading-none tracking-wide uppercase text-slate-900 text-balance">
            <Heart size={30} aria-hidden="true" fill="currentColor" className="mt-1 shrink-0 text-salsa-pink-deep" />
            {t('subtitle')}
          </h2>
          <div className="space-y-5 text-base md:text-lg leading-relaxed text-slate-700 text-pretty">
            <p>{t('p2')}</p>
            <p>{t('p3')}</p>
          </div>
        </div>
      </section>

      <div className="flex-grow w-full max-w-6xl mx-auto px-4 md:px-6 py-16 md:py-24 pb-20 md:pb-28 flex flex-col gap-16 md:gap-24">

        {/* PEOPLE WE HAVE SUPPORTED */}
        <section aria-labelledby="causes-intro">
          <div className="max-w-3xl">
            <p id="causes-intro" className="text-base md:text-lg leading-relaxed text-slate-700 text-pretty">{t('p4')}</p>
            <p className="mt-4 flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200/70">
              <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-600" />
              {t('ps')}
            </p>
          </div>

          <ul className="mt-8 grid gap-4 md:gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {causes.map((cause, idx) => (
              <li key={idx} className={`${CARD} flex flex-col p-6`}>
                <h3 className="font-bebas text-2xl md:text-[1.75rem] leading-tight tracking-wide uppercase text-slate-900 text-balance">
                  {cause.name}
                </h3>

                {cause.details && (
                  <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-slate-50 px-3.5 py-3 font-mono text-[13px] leading-relaxed text-slate-700 break-all select-all">
                    <Landmark size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400" />
                    {cause.details}
                  </p>
                )}

                {cause.link && (
                  <a
                    href={cause.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-auto pt-5 self-start inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 underline decoration-salsa-pink decoration-2 underline-offset-4 hover:text-salsa-pink-deep rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2"
                  >
                    {t('viewCampaign')} <ArrowUpRight size={16} aria-hidden="true" />
                    <span className="sr-only">: {cause.name}</span>
                  </a>
                )}
              </li>
            ))}

            <li className="flex min-h-36 items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-salsa-mint px-6 py-8 text-center">
              <Heart size={22} aria-hidden="true" className="text-teal-600" />
              <span className="font-bebas text-2xl md:text-[1.75rem] leading-none tracking-wide uppercase text-slate-500">{t('andManyOthers')}</span>
            </li>
          </ul>
        </section>

        {/* CLOSING */}
        <section className="relative overflow-hidden rounded-[2rem] bg-salsa-mint px-6 py-12 md:px-14 md:py-16 text-center">
          <Heart aria-hidden="true" fill="currentColor" className="pointer-events-none absolute -right-10 -bottom-12 w-56 h-56 md:w-72 md:h-72 text-white/30 rotate-12" />
          <div className="relative mx-auto max-w-2xl">
            <p className="font-bebas text-4xl md:text-6xl leading-[0.95] tracking-wide uppercase text-slate-900 text-balance">{t('p5')}</p>
            <p className="mt-4 text-base md:text-lg font-semibold text-slate-800 text-pretty">{t('p6')}</p>
            <div className="mt-8">{fiestaButton}</div>
          </div>
        </section>
      </div>

      <Footer />
    </main>
  );
}
