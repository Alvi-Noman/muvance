# Muvance Pay

`pay.muvance.com`: where clients pay Muvance Digital.

- `/` — anyone can pay: phone number, name, what it's for, amount, then Bangla QR or bank
  transfer and the transaction ID. The API matches them to a lead by phone number.
- `/p/<token>` — a payment link made in Admin > Accounts. Client, purpose and amount are filled in.
- `/p/<token>/receipt` — the invoice (before payment is confirmed) or the money receipt (after).
  "Download PDF" prints it; choose "Save as PDF".

Payments are confirmed by the team in Admin > Accounts after checking the bank. The receipt
only says "Paid" once they do.

The Bangla QR in `public/bangla-qr.png` is cropped to just the code (no address or phone). A new
one can be uploaded in Admin > Accounts > Payment methods.

Dev: `npm run dev -w @muvance/pay` (port 5181, `/api` proxied to the API on 4000).
