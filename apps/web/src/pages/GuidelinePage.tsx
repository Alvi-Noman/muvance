import { useEffect } from 'react';
import {
  ArrowDown,
  CalendarCheck,
  Compass,
  MessagesSquare,
  Presentation,
  Wallet,
} from 'lucide-react';
import { GUIDELINE_PRICE } from '@muvance/shared';
import { buttonStyles } from '@/components/ui/Button';
import { Container } from '@/components/ui/Container';
import { siteConfig } from '@/config/site';
import { PageHero } from '@/features/company';
import { GuidelineCheckout } from '@/features/guideline';
import { Reveal, SectionHeading } from '@/features/landing';
import { usePageMeta } from '@/hooks/use-page-meta';

const PRICE = `৳${GUIDELINE_PRICE.toLocaleString('en-US')}`;

const STEPS = [
  {
    icon: Wallet,
    title: 'Pay and pick a time',
    body: `Pay ${PRICE} by bKash, Nagad or bank transfer, then choose a time for your intake meeting.`,
  },
  {
    icon: MessagesSquare,
    title: 'Tell us about your business',
    body: 'In the intake meeting you walk us through what you sell, who buys it and where you want to go.',
  },
  {
    icon: Compass,
    title: 'We build your guideline',
    body: 'We take a few days to study your business and put together a clear plan for the next few months.',
  },
  {
    icon: Presentation,
    title: 'We present it to you',
    body: 'In a second meeting we take you through the guideline step by step, and answer your questions.',
  },
];

/**
 * The Growth Guideline checkout (muvance.com/guideline), for new and early-stage businesses that
 * aren't ready for ad management yet. The team sends people the link after a call, so it isn't
 * linked from the site and stays out of search results.
 */
export function GuidelinePage() {
  usePageMeta({
    title: `Growth Guideline for new businesses | ${siteConfig.name}`,
    description: `A clear plan to grow your new business over the next few months, built for you by the Muvance team. ${PRICE}, one time.`,
    canonical: `${siteConfig.url}/guideline`,
  });

  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);

  return (
    <>
      <PageHero
        eyebrow="Growth Guideline"
        icon={Compass}
        title={
          <>
            A clear plan to <em>grow your new business</em>
          </>
        }
        lead={`Just starting out, or sales still small? We study your business and show you, step by step, how to grow it over the next few months. ${PRICE}, one time.`}
        actions={
          <a href="#checkout" className={buttonStyles({ size: 'lg' })}>
            Get your guideline
            <ArrowDown
              className="size-4 transition-transform group-hover:translate-y-0.5"
              aria-hidden
            />
          </a>
        }
      />

      <section className="py-16 sm:py-24">
        <Container>
          <SectionHeading
            eyebrow="How it works"
            title={
              <>
                Two meetings, <em>one plan</em>
              </>
            }
          />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <Reveal key={step.title} delay={i * 60}>
                <div className="h-full rounded-3xl border border-black/5 bg-white/70 p-6 shadow-sm backdrop-blur">
                  <span className="grid size-10 place-items-center rounded-full bg-neutral-950 text-white">
                    <step.icon className="size-4" aria-hidden />
                  </span>
                  <p className="mt-5 text-xs font-medium tracking-[0.14em] text-neutral-400 uppercase">
                    Step {i + 1}
                  </p>
                  <h3 className="mt-1 text-lg font-medium">{step.title}</h3>
                  <p className="mt-2 text-sm text-neutral-600">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      <section id="checkout" className="scroll-mt-24 pb-24">
        <Container className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
          <div className="lg:sticky lg:top-28">
            <SectionHeading
              align="left"
              eyebrow="Checkout"
              title={
                <>
                  Get your <em>guideline</em>
                </>
              }
            />
            <p className="mt-5 text-neutral-600">
              One payment of <strong className="font-medium text-neutral-950">{PRICE}</strong>. It
              covers the intake meeting, the few days we spend building your guideline, and the
              presentation.
            </p>
            <p className="mt-4 flex items-start gap-2 text-sm text-neutral-500">
              <CalendarCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              Pick your intake time right after paying. We call you to confirm.
            </p>
          </div>
          <GuidelineCheckout price={GUIDELINE_PRICE} />
        </Container>
      </section>
    </>
  );
}
