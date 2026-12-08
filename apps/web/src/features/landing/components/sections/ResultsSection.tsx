import { Container } from '@/components/ui/Container';
import { cn } from '@/lib/cn';
import { caseStudies, stats } from '../../content';
import { Reveal } from '../shared/Reveal';
import { SectionHeading } from '../shared/SectionHeading';

export function ResultsSection() {
  return (
    <section id="results" className="py-24 sm:py-32">
      <Container>
        <SectionHeading
          eyebrow="Results"
          title={
            <>
              Numbers that <em>speak for themselves.</em>
            </>
          }
          description="We measure ourselves on one thing: profitable growth for the brands we work with."
        />

        <dl className="mt-16 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
          {stats.map((stat, i) => (
            <Reveal key={stat.label} delay={i * 100} className="border-t border-black/10 pt-6">
              <dt className="sr-only">{stat.label}</dt>
              <dd className="font-serif text-[clamp(3rem,6vw,4.75rem)] leading-none tracking-tight">
                {stat.value}
              </dd>
              <dd className="mt-3 max-w-[16ch] text-sm text-neutral-500">{stat.label}</dd>
            </Reveal>
          ))}
        </dl>

        <div className="mt-20 grid gap-4 md:grid-cols-3">
          {caseStudies.map((study, i) => (
            <Reveal
              key={study.brand}
              delay={i * 100}
              className="group rounded-[28px] border border-white/80 bg-white/70 p-3 shadow-[0_24px_60px_-32px_rgba(0,0,0,0.25)]"
            >
              <article>
                <div
                  className={cn(
                    'relative flex h-56 flex-col justify-between overflow-hidden rounded-[20px] bg-gradient-to-br p-5',
                    study.tone,
                  )}
                >
                  <span className="font-serif text-3xl">{study.brand}</span>
                  <div className="flex gap-2">
                    {study.metrics.map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-2xl border border-white/80 bg-white/70 px-4 py-2.5 backdrop-blur transition-transform duration-500 group-hover:-translate-y-1"
                      >
                        <p className="text-xl font-semibold tracking-tight">{metric.value}</p>
                        <p className="text-xs text-neutral-600">{metric.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="p-4 pt-5">
                  <p className="text-xs tracking-[0.12em] text-neutral-500 uppercase">
                    {study.industry}
                  </p>
                  <h3 className="mt-2 text-lg leading-snug font-medium">{study.headline}</h3>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
