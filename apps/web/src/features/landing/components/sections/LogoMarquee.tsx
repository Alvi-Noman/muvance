import { cn } from '@/lib/cn';
import { clientLogos } from '../../content';

// Varied type treatments so text placeholders read like distinct wordmarks.
const logoStyles = [
  'font-serif text-3xl italic',
  'text-xl font-bold tracking-[0.2em] uppercase',
  'text-2xl font-semibold tracking-tight',
  'font-serif text-3xl',
];

export function LogoMarquee() {
  // The list is rendered twice so the -50% loop is seamless.
  const logos = [...clientLogos, ...clientLogos];

  return (
    <section aria-label="Our clients" className="py-14 sm:py-20">
      <p className="px-4 text-center text-sm text-neutral-500">
        Trusted by fast-growing brands worldwide
      </p>
      <div className="marquee-mask mt-8 overflow-hidden">
        <ul className="flex w-max animate-marquee items-center hover:[animation-play-state:paused] motion-reduce:animate-none">
          {logos.map((logo, i) => (
            <li
              key={i}
              aria-hidden={i >= clientLogos.length}
              className={cn(
                'px-8 whitespace-nowrap text-neutral-400 transition-colors hover:text-neutral-900 sm:px-12',
                logoStyles[i % logoStyles.length],
              )}
            >
              {logo}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
