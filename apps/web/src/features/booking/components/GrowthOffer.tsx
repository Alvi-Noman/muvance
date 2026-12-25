import type { ReactNode } from 'react';
import { Check, CircleCheck } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { OfferChoice } from '@muvance/shared';
import type { OfferState } from '../lib/draft';

const scrollToCenter = (el: HTMLElement | null) =>
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });

const INCLUDED = [
  'পূর্ণাঙ্গ বিজনেস অডিট',
  'ডিজিটাল মার্কেটিং ও অ্যাড ক্যাম্পেইন পরিচালনা',
  'কন্টেন্ট স্ট্র্যাটেজি ও স্ক্রিপ্ট রাইটিং',
];

type GrowthOfferProps = {
  state: OfferState;
  /** Where the team will call them. */
  phone: string;
  onChoose: (choice: OfferChoice) => void;
};

/**
 * Shown instead of booking when monthly sales are under 4 lac: the ৳8,000 Growth Starter plan.
 * No payment here: either button puts them on the team's Under 4 lac list to be called.
 */
export function GrowthOffer({ state, phone, onChoose }: GrowthOfferProps) {
  const reduceMotion = useReducedMotion();

  if (state === 'interested') {
    return (
      <Done ref={scrollToCenter}>
        <span className="flex size-14 items-center justify-center rounded-full bg-emerald-400/15">
          <CircleCheck className="size-7 text-emerald-400" aria-hidden />
        </span>
        <h2 className="text-2xl font-bold">ধন্যবাদ!</h2>
        <p className="max-w-sm text-base leading-relaxed text-neutral-300">
          আমাদের টিম ২৪ ঘণ্টার মধ্যে আপনাকে কল করে Growth Starter প্রোগ্রামের বিস্তারিত জানাবে।
        </p>
        {phone && <p className="text-sm text-neutral-500">{phone} নম্বরে কল করা হবে</p>}
      </Done>
    );
  }

  if (state === 'budget_low') {
    return (
      <Done ref={scrollToCenter}>
        <h2 className="text-2xl font-bold">বুঝতে পেরেছি</h2>
        <p className="max-w-sm text-base leading-relaxed text-neutral-300">
          আপনার বাজেট অনুযায়ী কী করা যায়, তা জানাতে আমাদের টিম আপনাকে কল করবে।
        </p>
        <p className="text-sm text-neutral-500">রেভিনিউ/সেলস ৪ লাখ ছাড়ালে আবার বুক করুন</p>
      </Done>
    );
  }

  return (
    <div ref={scrollToCenter} lang="bn" className="space-y-5">
      <motion.div
        role="alert"
        initial={false}
        animate={reduceMotion ? undefined : { x: [0, -8, 8, -5, 5, 0] }}
        transition={{ duration: 0.5, ease: 'easeInOut' }}
        className="flex items-center gap-4 rounded-2xl border-[1.5px] border-red-400/60 bg-red-500/15 px-4 py-4 shadow-[0_0_0_5px_rgba(239,68,68,0.08),0_12px_32px_rgba(239,68,68,0.18)] sm:px-5"
      >
        <span className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-red-500 sm:size-12">
          <span
            className="absolute inset-0 rounded-full bg-red-500 motion-safe:animate-ping"
            aria-hidden
          />
          <span className="relative text-2xl leading-none font-black text-white" aria-hidden>
            !
          </span>
        </span>
        <div>
          <p className="text-lg leading-snug font-bold text-red-200 sm:text-xl">
            আপনার ফর্মটি সাবমিট হয়নি
          </p>
          <p className="mt-0.5 text-sm text-red-300">বুকিং সম্পন্ন হয়নি, নিচের তথ্যটি পড়ুন</p>
        </div>
      </motion.div>

      <h2 className="text-lg leading-relaxed font-semibold sm:text-xl">
        কমিশন মডেলে কাজ করতে মাসিক রেভিনিউ/সেলস কমপক্ষে{' '}
        <span className="my-0.5 inline-block -rotate-[1.5deg] rounded-md bg-gradient-to-r from-yellow-400 via-yellow-300 to-yellow-400 px-2 text-[1.2em] font-extrabold text-neutral-950 shadow-[0_6px_18px_rgba(250,204,21,0.25)]">
          ৪ লাখ টাকা
        </span>{' '}
        প্রয়োজন।
      </h2>
      <p className="text-base leading-relaxed text-neutral-300">
        আপনার বিজনেস এখনো সেই পর্যায়ে পৌঁছায়নি। তবে চিন্তার কিছু নেই, সেখানে পৌঁছাতে আমরাই আপনাকে
        সাহায্য করবো।
      </p>

      <div className="space-y-3 rounded-2xl bg-white p-5 text-neutral-950">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-lg font-bold">Growth Starter প্রোগ্রাম</p>
          <p className="text-2xl font-bold">
            ৮,০০০ <span className="text-sm font-medium text-neutral-600">টাকা/মাস</span>
          </p>
        </div>
        <p className="text-[15px] leading-relaxed text-neutral-700">
          আপনার অ্যাড এখন থেকে চালাবে আমাদের এক্সপার্ট টিম, মাত্র ৮,০০০ টাকা/মাসে।
        </p>
        <ul className="space-y-2 text-[15px]">
          {INCLUDED.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <Check
                className="mt-0.5 size-4.5 shrink-0 text-emerald-700"
                strokeWidth={3}
                aria-hidden
              />
              {item}
            </li>
          ))}
        </ul>
        <p className="border-t border-neutral-200 pt-3 text-[15px] leading-relaxed font-semibold">
          রেভিনিউ/সেলস{' '}
          <span className="bg-[linear-gradient(transparent_50%,#fde047_50%)] px-0.5 font-extrabold">
            ৪ লাখ
          </span>{' '}
          ছাড়ালেই আপনাকে কমিশন মডেলে নিয়ে যাবো।
        </p>
        <p className="text-sm text-neutral-600">(অ্যাড বাজেট আলাদা, সরাসরি Meta-তে পেমেন্ট হবে)</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onChoose('interested')}
          className="min-h-13 rounded-full bg-yellow-400 px-5 py-3 text-base font-bold text-neutral-950 shadow-[0_8px_24px_rgba(250,204,21,0.3)] transition hover:bg-yellow-300 focus-visible:ring-4 focus-visible:ring-yellow-400/40 focus-visible:outline-none"
        >
          সার্ভিসটি নিতে চাই
        </button>
        <button
          type="button"
          onClick={() => onChoose('budget_low')}
          className="min-h-13 rounded-full border border-white/30 px-5 py-3 text-base font-medium text-white transition hover:bg-white/10 focus-visible:ring-4 focus-visible:ring-white/20 focus-visible:outline-none"
        >
          আমার বাজেট এই মুহূর্তে কম
        </button>
      </div>
    </div>
  );
}

function Done({ ref, children }: { ref: (el: HTMLElement | null) => void; children: ReactNode }) {
  return (
    <div
      ref={ref}
      role="status"
      lang="bn"
      className="flex min-h-72 flex-col items-center justify-center gap-3 text-center"
    >
      {children}
    </div>
  );
}
