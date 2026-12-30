import { describe, expect, it } from 'vitest';
import { invoiceTotals, renderInvoice, type InvoiceData } from './templates';

const base: InvoiceData = {
  invoiceNo: 'MVNC-1',
  clientCompany: 'Acme',
  clientContact: 'Someone',
  clientEmail: 'a@example.com',
  clientAddress: 'Road 2\nBaridhara, Dhaka\nBangladesh',
  items: [{ name: 'Media buying', note: 'Month one', qty: '2', unitPrice: '10,000' }],
  discountType: 'percent',
  discount: '',
  invoiceDate: '2026-12-29',
  dueDate: '2027-01-05',
};

describe('invoice discount', () => {
  it('leaves the invoice as it was when blank', () => {
    expect(invoiceTotals(base)).toMatchObject({ discount: 0, total: 20000, tooBig: false });
    expect(renderInvoice(base)).not.toContain('Subtotal');
  });

  it('takes off a percentage', () => {
    const d = { ...base, discount: '12.5' };
    expect(invoiceTotals(d)).toMatchObject({ subtotal: 20000, discount: 2500, total: 17500 });
    const html = renderInvoice(d);
    expect(html).toContain('Discount (12.5%)');
    expect(html).toContain('BDT 17,500.00');
  });

  it('takes off a fixed amount', () => {
    const d: InvoiceData = { ...base, discountType: 'amount', discount: '1,500' };
    expect(invoiceTotals(d)).toMatchObject({ discount: 1500, total: 18500 });
  });

  it('flags a discount above the subtotal', () => {
    const d: InvoiceData = { ...base, discountType: 'amount', discount: '30000' };
    expect(invoiceTotals(d)).toMatchObject({ total: 0, tooBig: true });
    expect(invoiceTotals({ ...base, discount: '101' }).tooBig).toBe(true);
  });
});

describe('invoice memo', () => {
  it('says ad spend is separate, unless the invoice bills for it', () => {
    expect(renderInvoice(base)).toContain('Ad spend is paid separately');
    const ads = { name: 'Advertising cost', note: '', qty: '1', unitPrice: '5000' };
    expect(renderInvoice({ ...base, items: [...base.items, ads] })).not.toContain(
      'Ad spend is paid separately',
    );
  });
});
