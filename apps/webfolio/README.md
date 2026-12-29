# Muvance Webfolio

`webfolio.muvance.com`: thirteen concept websites that clients can try and pick as a reference.

- `public/index.html` is the portfolio. Each design has its own folder (`public/alna/`, …) and its
  pictures on the portfolio are in `public/assets/img/`.
- Plain HTML, no framework. Building copies `public/` to `dist/`.
- "Send reference" opens WhatsApp once a number is set in `CONTACT` in `public/index.html`. Until
  then it copies the message and opens muvance.com.
- "Preview here" shows a design in a frame, so this domain allows framing by itself (see `Caddyfile`).
- Pictures and fonts are cached for a day. Rename a file to make a change show at once.
