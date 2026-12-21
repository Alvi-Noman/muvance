import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { paymentPurposeLabels, txnMethodLabels, type PublicPaymentDto } from '@muvance/shared';
import { api, errorMessage } from '@/lib/api';
import { Alert, Shell, Spinner } from '@/ui';

/** The invoice's look (Admin > Invoice): Inter, quiet lines, the logo tile. */
const STYLE = `
  .doc{ --ink:#171721; --ink-2:#4A4A5A; --muted:#80808F; --line:#E7E7EE; --tile:#1C1C2B; --ok:#0F7B4E;
        width:210mm; min-height:296mm; background:#fff; padding:18mm 18mm 14mm; display:flex; flex-direction:column;
        font-family:"Inter",-apple-system,"Segoe UI",Helvetica,Arial,sans-serif; color:var(--ink-2);
        font-size:10.5pt; line-height:1.6; font-feature-settings:"ss01","cv11","tnum"; position:relative; }
  .doc header{ display:flex; justify-content:space-between; align-items:flex-start; }
  .doc h1{ margin:0; font-size:36pt; font-weight:400; color:var(--ink); letter-spacing:-.03em; line-height:1; }
  .doc .tile{ width:17mm; height:17mm; border-radius:3.2mm; background:var(--tile); display:grid; place-items:center;
              -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  .doc .tile svg{ width:10.5mm; height:auto; display:block; }
  .doc .sec{ margin-top:13mm; }
  .doc .grid3{ display:grid; grid-template-columns:37% 37% 26%; }
  .doc .grid2{ display:grid; grid-template-columns:39% 61%; }
  .doc .head{ color:var(--ink); font-weight:500; padding-bottom:3.2mm; border-bottom:1px solid var(--line); }
  .doc .body{ padding-top:4.5mm; }
  .doc .body p{ margin:0 0 2.8mm; }
  .doc .strong{ color:var(--ink); }
  .doc .kv{ display:grid; grid-template-columns:auto 1fr; column-gap:4mm; align-content:start; row-gap:1.2mm; }
  .doc .kv span{ white-space:nowrap; }
  .doc .kv span:nth-child(even){ color:var(--ink); }
  .doc .kv.wrap span:nth-child(even){ white-space:normal; word-break:break-all; }
  .doc table{ width:100%; border-collapse:collapse; }
  .doc th{ text-align:left; color:var(--ink); font-weight:500; padding:0 0 3.2mm; border-bottom:1px solid var(--line); }
  .doc td{ padding:4mm 0; border-bottom:1px solid var(--line); vertical-align:top; color:var(--ink); }
  .doc .r{ text-align:right; }
  .doc td small{ display:block; color:var(--muted); font-size:9pt; margin-top:1px; }
  .doc .total{ display:grid; grid-template-columns:39% 61%; padding-top:4mm; }
  .doc .total .lbl{ grid-column:2; display:flex; justify-content:space-between; align-items:baseline; }
  .doc .total .lbl span{ font-size:17pt; color:var(--ink); letter-spacing:-.015em; }
  .doc .total .lbl span:last-child{ font-weight:500; }
  .doc .stamp{ display:inline-block; margin-top:2mm; padding:1.2mm 3.5mm; border:1.5px solid currentColor; border-radius:2mm;
               font-weight:600; letter-spacing:.12em; font-size:9pt; text-transform:uppercase; }
  .doc .stamp.ok{ color:var(--ok); } .doc .stamp.wait{ color:#B26A00; } .doc .stamp.due{ color:var(--muted); }
  .doc footer{ margin-top:auto; padding-top:4mm; border-top:1px solid var(--line);
               display:flex; justify-content:space-between; gap:6mm; font-size:8.5pt; color:var(--muted); }
`;

const LOGO =
  '<polygon points="11.3,17.0 30.9,17.0 19.6,45.9 0.0,45.9"/><polygon points="39.5,17.0 59.1,17.0 47.8,45.9 28.2,45.9"/><polygon points="74.8,0.0 94.4,0.0 76.2,45.9 56.6,45.9"/>';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const at = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const amount = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Fits the A4 page to a phone's width on screen. Printing always uses the real size. */
function useFit() {
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => setZoom(Math.min(1, (window.innerWidth - 24) / 794));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return zoom;
}

/** The invoice, or the money receipt once Muvance has confirmed the payment. "Download" prints it. */
export function ReceiptPage() {
  const { token = '' } = useParams();
  const zoom = useFit();
  const payment = useQuery({
    queryKey: ['payment', token],
    queryFn: () => api.get<PublicPaymentDto>(`/pay/${token}`),
    retry: false,
  });

  const p = payment.data;
  const paid = p?.status === 'paid';
  const kind = paid ? 'Money receipt' : 'Invoice';
  useEffect(() => {
    // Browsers name the PDF after the page title.
    if (p) document.title = `Muvance ${kind} ${p.ref}`;
  }, [p, kind]);

  if (payment.isPending) {
    return (
      <Shell>
        <div className="flex justify-center py-20">
          <Spinner className="size-6 text-muted" />
        </div>
      </Shell>
    );
  }
  if (!p) {
    return (
      <Shell>
        <Alert>{errorMessage(payment.error)}</Alert>
      </Shell>
    );
  }

  const status =
    p.status === 'paid'
      ? { label: 'Paid', cls: 'ok' }
      : p.status === 'submitted'
        ? { label: 'Payment being checked', cls: 'wait' }
        : p.status === 'cancelled'
          ? { label: 'Cancelled', cls: 'due' }
          : { label: 'Unpaid', cls: 'due' };
  const total = p.amount ?? 0;

  return (
    <div className="print-wrap min-h-dvh bg-canvas px-3 py-4 sm:py-8">
      <style>{STYLE}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <Link
          to={`/p/${p.token}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden text-xs text-muted sm:inline">
            In the print window, choose “Save as PDF”.
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-white hover:bg-black"
          >
            <Download className="size-4" aria-hidden />
            Download PDF
          </button>
        </div>
      </div>

      <div
        className="print-page mx-auto w-fit shadow-[0_1px_3px_rgba(0,0,0,0.06),0_12px_40px_-12px_rgba(0,0,0,0.15)]"
        style={{ zoom }}
      >
        <article className="doc">
          <header>
            <div>
              <h1>{kind}</h1>
              <span className={`stamp ${status.cls}`}>{status.label}</span>
            </div>
            <div className="tile">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 96 46"
                fill="#FFFFFF"
                dangerouslySetInnerHTML={{ __html: LOGO }}
              />
            </div>
          </header>

          <div className="sec">
            <div className="grid3">
              <div className="head">From</div>
              <div className="head">{paid ? 'Received from' : 'To'}</div>
              <div className="head">Details</div>
            </div>
            <div className="grid3 body">
              <div>
                <p>
                  <span className="strong">Muvance Digital</span>
                  <br />
                  muvance.com
                </p>
                <p>
                  House 22, Road 2A
                  <br />
                  Nikunja 2, Khilkhet
                  <br />
                  Dhaka, Bangladesh
                </p>
              </div>
              <div>
                <p>
                  <span className="strong">{p.businessName || p.clientName || '—'}</span>
                  {p.businessName && p.clientName && (
                    <>
                      <br />
                      Attn: {p.clientName}
                    </>
                  )}
                  {p.phone && (
                    <>
                      <br />
                      {p.phone}
                    </>
                  )}
                </p>
              </div>
              <div className="kv">
                <span>{paid ? 'Receipt no.' : 'Invoice no.'}</span>
                <span>{p.ref}</span>
                <span>Date</span>
                <span>{day.format(new Date(p.paidAt ?? p.createdAt))}</span>
                <span>Currency</span>
                <span>BDT</span>
              </div>
            </div>
          </div>

          <div className="sec">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '70%' }}>Item</th>
                  <th className="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    {paymentPurposeLabels[p.purpose]}
                    {p.detail && <small>{p.detail}</small>}
                  </td>
                  <td className="r">{p.amount != null ? `BDT ${amount.format(total)}` : '—'}</td>
                </tr>
              </tbody>
            </table>
            <div className="total">
              <div className="lbl">
                <span>{paid ? 'Amount received' : 'Total'}</span>
                <span>{p.amount != null ? `BDT ${amount.format(total)}` : '—'}</span>
              </div>
            </div>
          </div>

          <div className="sec">
            <div className="grid2">
              <div className="head">Payment</div>
              <div className="head">Memo</div>
            </div>
            <div className="grid2 body">
              <div className="kv wrap">
                {p.method ? (
                  <>
                    <span>Paid via</span>
                    <span>{txnMethodLabels[p.method]}</span>
                  </>
                ) : (
                  <>
                    <span>Pay at</span>
                    <span>
                      {window.location.host}/p/{p.token}
                    </span>
                  </>
                )}
                {p.trxId && (
                  <>
                    <span>Transaction ID</span>
                    <span>{p.trxId}</span>
                  </>
                )}
                {p.submittedAt && (
                  <>
                    <span>Sent</span>
                    <span>{at.format(new Date(p.submittedAt))}</span>
                  </>
                )}
                {p.paidAt && (
                  <>
                    <span>Received</span>
                    <span>{at.format(new Date(p.paidAt))}</span>
                  </>
                )}
              </div>
              <div>
                <p>
                  {paid
                    ? `Thank you. Muvance Digital has received BDT ${amount.format(total)} for ${paymentPurposeLabels[p.purpose]}${p.detail ? ` (${p.detail})` : ''}.`
                    : p.status === 'submitted'
                      ? 'Thank you. We are confirming your payment with the bank. Once confirmed, this page becomes your money receipt.'
                      : `Please pay on your payment page (bank transfer, bKash, Nagad or Bangla QR) and use ${p.ref} as the reference.`}
                </p>
                {p.clientNote && <p>Your note: {p.clientNote}</p>}
              </div>
            </div>
          </div>

          {!paid && p.methods.bank && (
            <div className="sec">
              <div className="grid2">
                <div className="head">Bank transfer</div>
                <div className="head">&nbsp;</div>
              </div>
              <div className="grid2 body">
                <div className="kv wrap">
                  <span>Bank</span>
                  <span>{p.methods.bank.bankName}</span>
                  <span>Account name</span>
                  <span>{p.methods.bank.accountName}</span>
                  <span>Account no.</span>
                  <span>{p.methods.bank.accountNo}</span>
                  {p.methods.bank.branch && (
                    <>
                      <span>Branch</span>
                      <span>{p.methods.bank.branch}</span>
                    </>
                  )}
                  {p.methods.bank.routingNo && (
                    <>
                      <span>Routing no.</span>
                      <span>{p.methods.bank.routingNo}</span>
                    </>
                  )}
                </div>
                <div />
              </div>
            </div>
          )}

          <footer>
            <span>
              Muvance Digital · {kind} {p.ref}
            </span>
            <span>{paid ? 'Issued electronically. No signature needed.' : 'Page 1 of 1'}</span>
          </footer>
        </article>
      </div>
    </div>
  );
}
