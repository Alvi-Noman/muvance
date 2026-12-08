import type { CheckoutPaymentMethod } from '@muvance/shared';

/**
 * Where people send the Growth Guideline payment. Fill these in when the accounts are ready:
 * anything left as null shows "Coming soon" on the checkout.
 */
export const paymentDetails: Record<
  CheckoutPaymentMethod,
  { label: string; rows: { label: string; value: string | null }[]; how: string[] }
> = {
  bkash: {
    label: 'bKash',
    rows: [
      // TODO: the bKash number (and whether it's Personal or Merchant).
      { label: 'bKash number', value: null },
      { label: 'Account type', value: 'Personal' },
    ],
    how: [
      'Open your bKash app and choose Send Money.',
      'Send the amount to the number above.',
      'Copy the Transaction ID (TrxID) from the confirmation and enter it below.',
    ],
  },
  nagad: {
    label: 'Nagad',
    rows: [
      // TODO: the Nagad number, if you take Nagad.
      { label: 'Nagad number', value: null },
    ],
    how: [
      'Open your Nagad app and choose Send Money.',
      'Send the amount to the number above.',
      'Copy the Transaction ID from the confirmation and enter it below.',
    ],
  },
  bank: {
    label: 'Bank transfer',
    rows: [
      // TODO: the bank account details.
      { label: 'Account name', value: null },
      { label: 'Account number', value: null },
      { label: 'Bank', value: null },
      { label: 'Branch', value: null },
      { label: 'Routing number', value: null },
    ],
    how: [
      'Transfer the amount from your bank app, internet banking or at the branch.',
      'Enter your account number and the transfer reference below.',
    ],
  },
};

/** A method is ready once all its details are filled in. */
export const isPaymentMethodReady = (method: CheckoutPaymentMethod) =>
  paymentDetails[method].rows.every((row) => row.value !== null);
