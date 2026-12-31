# WhatsApp Catalog Generator

[![CI](https://github.com/kilianvega-dev/whatsapp-catalog-generator/actions/workflows/ci.yml/badge.svg)](https://github.com/kilianvega-dev/whatsapp-catalog-generator/actions/workflows/ci.yml) · **English** · [Español](README.es.md)

Generate print-ready **PDF product catalogs where every photo is a WhatsApp button**: tapping a product opens a chat with the seller and a pre-filled message naming that exact product.

Built for small furniture stores in Colombia that sell through WhatsApp and Instagram. It has been used to deliver real catalogs to several clients; this repository contains the generator with a fictional brand ("Muebles Demo") and public-domain demo photos.

**[Download the sample PDF](https://github.com/kilianvega-dev/whatsapp-catalog-generator/releases/latest/download/muebles-demo-catalog.pdf)** and tap any photo to try the WhatsApp links.

<p align="center">
  <img src="docs/page-01.jpg" width="24%" alt="Cover">
  <img src="docs/page-03.jpg" width="24%" alt="Section divider">
  <img src="docs/page-04.jpg" width="24%" alt="Product page">
  <img src="docs/page-16.jpg" width="24%" alt="Back cover">
</p>

## Features

- **One JSON file drives everything**: brand, WhatsApp number, socials, sections, products, photos and all visible texts (so the catalog can be in any language).
- **Clickable PDF**: every photo, footer and call-to-action links to `api.whatsapp.com/send` with a per-product message; the table of contents links to each page.
- **Automatic verification** after rendering: all images loaded, every image is a WhatsApp link, no page overflows, and the set of links inside the PDF matches the expected set exactly (nothing missing, nothing extra).
- **Same HTML, two outputs**: A4 pages for the PDF, and a single-column layout when the HTML is opened on a phone.
- Photos are resized and compressed with `sharp`, and are **never cropped** (a client requirement: the whole product must be visible).
- Config validation with clear errors (missing photos, duplicate product codes, malformed phone numbers).

## Make a catalog from the web page

No JSON needed: run the generator page, fill in the business, pick a design and add products with their photos.

```bash
npm install
npm run app            # then open http://localhost:3000
```

The page runs on your own computer (photos never leave it), shows the verified PDF and lets you download it. Nine designs ship:

| Portrait (A4) | Landscape (A4) |
|---|---|
| `fresco` (default): white, rounded, teal | `rose-boutique`: white rounded cards on blush, script titles |
| `graphite`: dark + gold | `atelier`: blush panels with gold stitching, zigzag product pages |
| `crema`: cream + terracotta, serif titles | `champana-moderno`: photos with an offset blush block, spaced capitals |
| `rose-real`: rosy ivory, double gold frame, diamond ornament | |
| `editorial-blush`: blush cover, big gold section numbers | |
| `champana-rosa`: photo on top, blush block below, light Jost | |

Any `styles/theme-<name>.css` you add shows up in the picker; a cover screenshot in `app/previews/<name>.jpg` becomes its thumbnail. A theme loads its own fonts by starting with a comment such as `/* fonts: playfair-display/500 dm-sans/400 */` (installed `@fontsource` packages), and switches to landscape with `@page { size: 297mm 210mm }` plus a matching `.page` size.

## Quick start (JSON)

Requires Node.js 22.13+ and Chrome, Edge or Chromium installed.

```bash
npm install
npm run catalog        # builds dist/catalog.html and renders + verifies dist/catalog.pdf
npm test               # unit tests + PDF link check (opens the browser)
```

If the browser is not auto-detected, set `BROWSER_PATH` to its executable.

## Configuration

`catalog.json` (abridged):

```json
{
  "brand": "Muebles Demo",
  "whatsapp": "573000000000",
  "whatsappDisplay": "+57 300 000 0000",
  "message": "Hola, vi el producto {name} ({code}) en el catálogo y quisiera más información.",
  "minPhotos": 3,
  "cover": "sillon-versalles-1",
  "sections": [
    {
      "name": "Salas",
      "cover": "sofa-imperial-1",
      "products": [
        { "code": "S01", "name": "Sofá Imperial", "photos": ["sofa-imperial-1", "sofa-imperial-2", "sofa-imperial-3"] }
      ]
    }
  ],
  "texts": { "cta": "Consulta medidas, colores y precio por WhatsApp", "...": "..." }
}
```

- Photos are looked up as `photos/<id>.jpg`.
- `message` supports `{name}`, `{code}` and any other product field.
- A section with a `cover` photo gets a full-page divider; without it, products follow directly.
- Products with fewer than `minPhotos` photos are skipped, so no page ends up with a lonely photo.

## How it works

```
catalog.json ──► src/build.mjs ──► dist/catalog.html + img/ + fonts/ + links.json
                     │  validateConfig, planPages (src/lib.mjs)
                     ▼
               src/pdf.mjs ──► dist/catalog.pdf
                     │  Puppeteer prints the HTML (CSS @page A4)
                     └─ pdf.js reads the PDF back and checks its link annotations against links.json
```

- `src/lib.mjs`: pure functions (link building, template filling, validation, page planning), all unit tested.
- `src/build.mjs`: renders the HTML from small template functions and prepares assets.
- `src/app.mjs`: the local web page; it writes the form into a temporary `catalog.json` and runs the two scripts above.
- `src/pdf.mjs`: prints to PDF and verifies the output; `--screenshots` saves page previews to `docs/`.

### Design decisions

- **`api.whatsapp.com/send` instead of `wa.me`**: during testing with real clients, `wa.me` and `whatsapp://` links failed in some mobile PDF viewers.
- **HTML + CSS print instead of a PDF library**: layout, fonts and responsive behavior come for free, and the same file doubles as a mobile web catalog.
- **Verify the PDF, not just the HTML**: Chromium can silently drop links (e.g. on overlapping elements), so the final PDF is parsed and its links compared with what was generated.

## Roadmap

Planned work (CLI on npm, more themes, prices, QR codes, CSV import, static site export) is in [ROADMAP.md](ROADMAP.md) and the open issues. Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Demo photos: The Metropolitan Museum of Art Open Access collection via Wikimedia Commons, CC0. See [photos/CREDITS.md](photos/CREDITS.md).

## License

MIT
