# Company identity and printed invoices

`frontend/src/components/CompanyLogo.jsx` is shared by the sign-in page, workspace shell and invoice preview. It preserves image proportions, handles a missing or failed logo image and renders a text wordmark as the fallback. The DAS initials used by that fallback and the browser icon are text identity, not a recreation of the company's official logo.

## Installing the approved logo

The approved 3840 × 2160 PNG from upload cf75dd7 is bundled as `frontend/src/assets/destinlane-logo.png`. The original file and built asset have matching SHA-256 hashes. Chromium verified the mobile login, mobile and desktop headers, and invoice print layout.

1. Obtain the original, approved PNG, WebP or SVG. Prefer a transparent background and a legible dark-on-light variant. Do not substitute a stock shield or redraw the trademark.
2. Save the full wordmark as `frontend/src/assets/destinlane-logo.png` (or jpg, jpeg, webp). Keep one approved file. Vite bundles it automatically.
3. When no bundled file is available, `VITE_COMPANY_LOGO_URL` can point to an approved public logo URL. Never use an expiring private URL.
4. Replace `frontend/public/favicon.svg` with a suitable approved small-icon asset if provided. The current DAS text icon deliberately replaces the unrelated Vite template icon.
5. Check the login, expanded and collapsed sidebar, narrow mobile layout and printed invoice. Ensure the image is not stretched or clipped. A failed image must leave the company name readable.

`CompanyLogo` accepts `compact`, `className`, `name`, `subtitle`, `logoUrl` and `imageClassName`. Use the live company profile for the legal name in business documents. The default public sign-in identity is DestinLane Allied Services Pvt Ltd.

## Invoice presentation

The browser invoice preview uses the recorded invoice number, client, billing month, issue/due dates, subtotal, tax rate, tax amount and total. Company address, GSTIN and contact details come from the company profile; missing values are omitted. A zero tax rate remains zero. The layout does not invent payment terms, bank details, detailed deployment descriptions, a signature exemption or digital-verification claims.

`company-branding.css` isolates `.invoice-print-sheet` for browser printing and resets its modal ancestors to prevent clipping. Other page content and invoice action buttons are excluded from print. Company-profile loading or failure disables the print action. This work does not change backend-generated PDFs, invoice calculations, statutory treatment or invoice data. The present invoice API supplies an aggregate services amount; it does not supply a detailed item or GST component breakdown. Obtain accountant review before treating the print layout as a complete statutory invoice for a particular transaction.

## Sign-in behavior

The form keeps the existing login API, recovery redirect and first-password-change behavior. Login IDs are trimmed; passwords are passed unchanged. Inputs have associated labels, username/current-password autocomplete, a pending state and an accessible failure message. No role selector, sample credentials or invented business statistics appear on the sign-in page.

## Approved map and branding release · 13 December 2026

Production base 1e5d169. Revert the release commit or restore deployment dpl_12zsXmPbuFw7WdFM9Mviu4PbmozE if verification fails. No migrations or preview access controls are included.

The desktop login places the map to the left of the sign-in card. On narrow screens the form comes first. The public view contains no business data. Dashboard and management read active client names and billing PINs in one additional query gated by clients.view. Client Master reuses the authorized directory and merges confirmed writes immediately. Reopen or refresh the dashboard for changes made elsewhere. This requires no schema changes, paid API or external address lookup.

The map groups clients sharing a PIN. Missing and unmatched PINs stay in a separate list. Positions approximate billing areas and cannot identify a deployment site.

Data credits under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) as of 13 December 2026

- [DataMeet India community state boundaries](https://github.com/datameet/maps/tree/master/States), Admin2.shp simplified with GDAL at 0.035 degrees. The SVG uses x = (longitude − 67) × 18.5 and y = (38 − latitude) × 20. Review current official boundaries and display requirements before production.
- [GeoNames India postal data](https://download.geonames.org/export/zip/IN.zip), 19,238 six-digit codes, median latitude and longitude by PIN rounded to three decimals. Review anomalous estimates against verified postal data before operational use.

Verification before release included 43 backend tests against isolated databases, 7 dashboard and 6 workflow browser tests, production build, lint with warnings, and mobile and desktop sign-in checks. A regression test covers nearby PIN selection. The selected marker ignores pointer events so it cannot intercept clicks intended for a nearby area.
