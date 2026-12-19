# VendorVerify

Lightweight vendor due-diligence for Ghanaian online trade. Check a seller's
identity and trading history before money changes hands.

**Live demo:** https://mrramissah.github.io/VendorVerify/

Buying from Instagram, TikTok, WhatsApp and Facebook sellers is normal in
Ghana, and so is losing money to a seller who disappears after the MoMo
payment lands. VendorVerify slows that payment down. You record what you
actually checked about a seller, log how each trade went, and get a score
with plain-language reasons before you pay the next one.

It runs entirely in your browser. No account, no server, no tracking, and
your records never leave your device unless you export them yourself.

![Dashboard: passes by stamp tally, quick check field, flagged pass strips with full-size verdict stamps](docs/screenshots/dashboard.png)

## What it does

- **Dashboard** as a stack of trader's passes on a price-tag yellow
  field: a passes-by-stamp tally, flagged passes first with full-size
  verdict stamps, recent checks (never repeating a flagged pass), and a
  quick check search by name or phone number.
- **Vendor records** for each seller: name, business, phone, MoMo number,
  network (MTN, Telecel, AT) and registered name, location, category,
  selling accounts and notes. Ghana phone numbers are validated and
  formatted, the network is guessed from the prefix as a hint, and a MoMo
  name that does not match the seller is flagged on the spot.
- **A weighted verification checklist**: identity seen, MoMo name match,
  business registration, trading history, references checked, physical
  location, escrow or pay on delivery, and prior disputes. Each answer is
  Yes, No or Not checked. Unchecked items earn only a quarter of their
  points, so gaps stay visible instead of quietly passing.
- **A score from 0 to 100 stamped on the pass** (Trusted, Caution,
  High risk, Avoid), a confidence level based on how much you checked,
  plain-language advice for before you pay, with warning signs and the
  score breakdown one tap away under "Why this stamp". Never a bare number.
- **A trade log** per vendor: item, amount in GH₵, date and outcome
  (delivered, delayed, dispute, scam reported). Delivered trades raise the
  score, disputes pull it down, and a scam report caps the score in Avoid
  territory whatever the checklist says.
- **A printable verification report** for each vendor: the pass itself
  prints, stamp, tear line and barcode included, so a check can be shared
  with a buying group or kept on file.
- **Search, filter and sort** by verdict, category, score and recency.
- **Import and export** of the whole dataset as JSON, plus reset to sample
  data and delete everything.
- **Sample data** on first run: six fictional sellers covering every
  verdict, clearly labelled as sample in the interface. No real people.

![A trader's pass for Boateng Phones: CAUTION stamp, ticked checklist, before-you-pay advice, trade history below the tear line](docs/screenshots/vendor-detail.png)

![All passes list: mini pass strips with verdict stamps, search and filters](docs/screenshots/vendors.png)

<p>
  <img src="docs/screenshots/mobile.png" alt="Vendor list on a phone" width="300">
</p>

## Quick start

No build step and no dependencies. Any static file server works:

```bash
git clone https://github.com/MrrAmissah/VendorVerify.git
cd VendorVerify
python3 -m http.server 4173
# then open http://127.0.0.1:4173
```

Or with Node:

```bash
npm start
```

Opening `index.html` directly from disk also works in most browsers, but a
local server is the reliable route because the app uses JavaScript modules.

To deploy, publish the folder as a static site (GitHub Pages, Netlify,
Render, Cloudflare Pages). There is nothing to configure and no environment
variables.

## How scoring works

The checklist is worth 100 points, weighted by how much each check actually
protects a buyer:

| Check | Points |
| --- | ---: |
| MoMo name matches seller | 18 |
| Identity seen | 15 |
| Trading history | 14 |
| References checked | 12 |
| Escrow or pay on delivery | 12 |
| Business registered | 10 |
| No prior disputes found | 10 |
| Physical location known | 9 |

Yes earns full points, Not checked earns a quarter, No earns nothing and is
listed as a warning sign. Trade history then adjusts the score: delivered
+2 each (up to +8), delayed -3 each (down to -9), dispute -8 each (down to
-16). A scam report caps the final score at 29.

Verdicts: **Trusted** 80 and above, **Proceed with caution** 60 to 79,
**High risk** 40 to 59, **Avoid** below 40. Confidence (High, Medium, Low)
reflects how much of the checklist you answered, so a high score built on
barely checking anything reads differently from one built on real checks.
The app explains all of this on its "How scoring works" page too.

## Honest limits

VendorVerify is a record-keeping and checklist tool. It does not check the
Registrar of Companies, GRA, any telco or any bank. It cannot tell you
whether a Ghana Card is genuine, whether a MoMo account really belongs to
the seller, or whether a shop exists. Every point comes from checks you did
yourself.

What it does is make those checks hard to skip and easy to find next time.
For large amounts, meet in person, use escrow, or pay on delivery. A good
score is never a guarantee. If you are scammed, report the number to your
network and to the police, and log it here so the next check starts with
that knowledge.

## Privacy

Local-first by design. Records are stored in your browser's local storage
on your device. There are no analytics, no external requests and no
accounts. Export creates a JSON file you control. Clearing browser data
deletes your records, so export a backup now and then.

## Project structure

```text
index.html            App shell and dialogs
css/styles.css        All styling: the trader's pass identity
assets/fonts/         Self-hosted OFL fonts (Archivo Black, Libre Franklin,
                      IBM Plex Mono, Caveat) with their licence files
js/logic.js           Pure logic: scoring, validation, search, import/export
js/app.js             Browser app: state, rendering, events
js/sample-data.js     Fictional sample sellers, labelled in the UI
tests/logic.test.js   Node test suite for the logic module
scripts/screenshots.sh  Regenerates the README screenshots
docs/screenshots/     Real screenshots of the running app
```

The logic module has no DOM or storage dependencies, so the same code runs
in the browser and under Node's test runner.

## Tests

```bash
npm test
```

23 tests cover scoring and verdict bands, the scam cap, Ghana phone
validation and formatting, network hints, MoMo name matching, search and
filters, dashboard stats, and import/export round-trips including rejection
of files that are not VendorVerify exports.

## Accessibility

Semantic landmarks, labelled controls, visible focus, keyboard-operable
checklist boxes and dialogs (native `<dialog>` with focus return), verdicts
shown as stamped text and not colour alone, 44px touch targets, and
`prefers-reduced-motion` support. Layouts are checked at 390px and 1440px.

## Roadmap

- Shareable read-only report links for buying groups
- Duplicate detection when the same phone number is added twice
- Optional photo attachments for receipts and ID checks (stored locally)
- Twi and Ga interface translations
- A community scam-number list, opt-in and moderated, with a clear
  dispute process before any number is published

## Contributing

Issues and pull requests are welcome. Keep the app dependency-free and
local-first, add tests for logic changes, and regenerate screenshots with
`scripts/screenshots.sh` when the interface changes. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

MIT. See [LICENSE](LICENSE). The bundled fonts are licensed under the
SIL Open Font License 1.1; see the `OFL-*.txt` files in `assets/fonts/`.
