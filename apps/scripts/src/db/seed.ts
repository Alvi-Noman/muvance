import { addDays, todayDhaka } from '@/lib/dates';
import { getDb, schema } from './index';

/** A demo client and problem-solving product with a complete brief, so every feature can be tried. */
export async function seedDemo(workspaceId: string, userId: string | null) {
  const db = await getDb();
  const today = todayDhaka();
  return db.transaction(async (tx) => {
    const [client] = await tx
      .insert(schema.client)
      .values({
        workspaceId,
        name: 'Demo: FreshHome BD',
        notes:
          'DEMO CLIENT (sample data for trying the app, not a real brand).\nVoice: friendly elder-sibling tone, practical, no exaggeration. Do: show real kitchens and real use. Don’t: use fear about health or mock customers.',
      })
      .returning();
    const [product] = await tx
      .insert(schema.product)
      .values({
        workspaceId,
        clientId: client!.id,
        name: 'ClearDrain',
        businessType: 'problem_solving',
        competitionLevel: 'has_competition',
        priceOffer: '১টা ৫৯০ টাকা, ২টা নিলে ৯৯০ টাকা (ডেমো অফার)',
        whatItDoes:
          'A powder drain cleaner. Pour it into a blocked kitchen or bathroom drain, add hot water, wait 30 minutes and the blockage from grease, hair and soap clears without a plumber.',
        whoBuys:
          'Housewives and working women in Dhaka/Chattogram flats, 25–45, who deal with blocked kitchen sinks and bathroom drains; also bachelors in shared flats.',
        problems: [
          'Kitchen sink gets blocked by oil and food waste',
          'Bathroom drain blocked by hair, water stands while showering',
          'Bad smell coming from the drain',
          'Plumber costs money and takes time to come',
        ],
        benefits: [
          'Works in 30 minutes',
          'No plumber needed',
          'Removes drain smell',
          'One pack is enough for 3–4 uses',
          'Safe for PVC and metal pipes',
        ],
        deliveryPayment:
          'Cash on delivery all over Bangladesh. Dhaka 1–2 days (৳70), outside Dhaka 2–4 days (৳130). Check the product before paying.',
        cpaCapTk: 250,
        provenResults:
          'DEMO SAMPLE: 4,200+ packs sold in the last 6 months; 92% of buyers who left feedback said one use cleared the drain.',
        realReviews:
          'DEMO SAMPLE: "রান্নাঘরের সিংক ৩ দিন ধরে জ্যাম ছিল, একবার দিয়েই পানি নেমে গেছে।" (Nasrin, Mirpur)\n"বাথরুমের ড্রেনে চুল আটকে থাকত, এখন মাসে একবার দেই।" (Rakib, Chattogram)',
        realComments:
          'DEMO SAMPLE: "এটা কি পাইপ নষ্ট করে?" / "দাম একটু বেশি না?" / "আসলেই কি কাজ করে নাকি ভিডিওতেই?"',
        callNotes:
          'DEMO SAMPLE: People ask if it is safe for old pipes, how many times one pack works, whether they can check before paying, and if it smells bad.',
        objections: [
          'Will it damage my pipes?',
          'Price is higher than local powders',
          'Does it really work or only in videos?',
        ],
        expertInfo: '',
        returnPolicy:
          'DEMO SAMPLE: If it doesn’t work on first use, message us within 7 days for a free replacement pack.',
        comboDetails: '২টা প্যাক ৯৯০ টাকা (১৯০ টাকা সাশ্রয়)',
        offerDeadline: '',
        restockInfo: '',
        milestone: '',
        links: '',
      })
      .returning();

    const day = (n: number) => addDays(today, -n);
    await tx.insert(schema.angle).values([
      {
        workspaceId,
        productId: product!.id,
        source: 'generated',
        name: 'Plumber cost saver',
        oneLiner: 'Flat owners tired of paying a plumber for every blocked sink',
        stage: 'MOF',
        hookBn: 'প্লাম্বার ডাকার আগে এটা দেখুন',
        subHeadlineBn: 'সিংক জ্যাম ৩০ মিনিটে পরিষ্কার, কোনো মিস্ত্রি লাগবে না',
        visualIdea: 'Split: plumber bill vs ClearDrain pack on a kitchen counter',
        proofElement: '4,200+ packs sold',
        ctaBadge: 'ক্যাশ অন ডেলিভারি',
        whyItCouldWin: 'Money pain is immediate and the comparison is easy to understand',
        status: 'lost',
        testDate: day(2),
        spendTk: 310,
        purchases: 1,
        createdBy: userId,
      },
      {
        workspaceId,
        productId: product!.id,
        source: 'generated',
        name: 'Shower water standing',
        oneLiner: 'People whose bathroom floods while showering because of hair in the drain',
        stage: 'MOF',
        hookBn: 'গোসলের সময় পানি জমে থাকে?',
        subHeadlineBn: 'চুল আর সাবানের জ্যাম এক প্যাকেই পরিষ্কার',
        visualIdea: 'Close-up of standing water around feet in a bathroom, then clear drain',
        proofElement: 'Review from Rakib, Chattogram',
        ctaBadge: 'অর্ডার করুন',
        whyItCouldWin: 'Very relatable daily frustration, strong visual',
        status: 'daily_winner',
        testDate: day(2),
        spendTk: 420,
        purchases: 3,
        createdBy: userId,
      },
    ]);
    return { clientId: client!.id, productId: product!.id };
  });
}
