import type { UnfinishedField } from '@muvance/shared';

/** The booking form's fields, as the website labels them. */
export const FIELD_LABELS: Record<UnfinishedField, string> = {
  name: 'Name',
  phone: 'Phone number',
  businessName: 'Business name',
  website: 'Website',
  monthlySales: 'Average monthly sales',
  message: 'Anything we should know?',
};
