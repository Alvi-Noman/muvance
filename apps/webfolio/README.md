# Muvance Webfolio

`webfolio.muvance.com`: thirteen concept websites that clients can try and pick as a reference.

- `public/index.html` is the portfolio. Each design has its own folder (`public/alna/`, …) and its
  pictures on the portfolio are in `public/assets/img/`.
- Plain HTML, no framework. Building copies `public/` to `dist/`.
- "Book a call" at the bottom asks for a time, name, business name, phone and a reference website
  (optional). It uses `/api/webfolio` (hours and blocked times from the admin's Settings, with its
  own calendar). Bookings appear in Admin > 10k Website leads.
- "Preview here" shows a design in a frame, so this domain allows framing by itself (see `Caddyfile`).
- Pictures and fonts are cached for a day. Rename a file to make a change show at once.
