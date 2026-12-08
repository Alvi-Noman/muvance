import { Star } from 'lucide-react';
import { Container } from '@/components/ui/Container';
import { cn } from '@/lib/cn';
import { testimonials } from '../../content';
import { Reveal } from '../shared/Reveal';
import { SectionHeading } from '../shared/SectionHeading';

export function TestimonialsSection() {
  return (
    <section id="testimonials" className="py-24 sm:py-32">
      <Container>
        <SectionHeading
          eyebrow="Testimonials"
          title={
            <>
              Don&apos;t take <em>our word</em> for it.
            </>
          }
          description="Founders and growth leads on what it's like to work with us."
        />

        <div className="mt-16 gap-4 md:columns-2 lg:columns-3">
          {testimonials.map((t, i) => {
            const featured = i === 0;
            return (
              <Reveal key={t.name} delay={(i % 3) * 100} className="mb-4 break-inside-avoid">
                <figure
                  className={cn(
                    'rounded-[28px] p-7 sm:p-8',
                    featured
                      ? 'bg-neutral-950 text-white'
                      : 'border border-white/80 bg-white/70 shadow-[0_24px_60px_-32px_rgba(0,0,0,0.25)]',
                  )}
                >
                  <div className="flex gap-0.5" aria-label="5 out of 5 stars">
                    {Array.from({ length: 5 }).map((_, s) => (
                      <Star
                        key={s}
                        className={cn(
                          'size-4',
                          featured ? 'fill-white text-white' : 'fill-neutral-900 text-neutral-900',
                        )}
                        aria-hidden
                      />
                    ))}
                  </div>
                  <blockquote
                    className={cn(
                      'mt-6',
                      featured
                        ? 'font-serif text-3xl leading-tight sm:text-4xl'
                        : 'text-base leading-relaxed text-neutral-700',
                    )}
                  >
                    &ldquo;{t.quote}&rdquo;
                  </blockquote>
                  <figcaption className="mt-8 flex items-center gap-3">
                    <span className={cn('size-10 rounded-full bg-gradient-to-br', t.tone)} />
                    <div>
                      <p className="text-sm font-medium">{t.name}</p>
                      <p
                        className={cn(
                          'text-sm',
                          featured ? 'text-neutral-400' : 'text-neutral-500',
                        )}
                      >
                        {t.role}
                      </p>
                    </div>
                  </figcaption>
                </figure>
              </Reveal>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
