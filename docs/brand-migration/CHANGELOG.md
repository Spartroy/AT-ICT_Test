# Changelog: brand-system

## Done
- **Assets**: Jumper, Absans, Cairo, Poppins in `public/fonts` (`brand-fonts.css`, `font-display: swap`, Jumper Bold and Poppins Regular/Bold preloaded); logo, photo, dots texture in `public/brand`. Google Fonts link removed.
- **Tokens/system**: `styles/brand.css` (kits, tag, wavy, accent word, CTA, avatar, strip, components). Existing colour tokens remapped to `#C8103E` family; `--font-display` is now JX. Component set in `components/brand`, gallery at `/brand` (dev only).
- **Home**: dark hero with brand header, tag, JX headline with one wavy word, Arabic line, WhatsApp CTA, circular photo, watermark and dots; intro video moved into a modal (same iframe); stats row kept. New cream "three roles" section, red "Ten per group" section with session facts, red final CTA. Existing sections unchanged apart from the shared token changes.
- **Global**: WhatsApp pill in the nav (wide screens), footer strip (Cambridge IGCSE ICT 0417 + wordmark), 404 page.

## Not done yet
- Login/register modal, About, student, parent, teacher and assistant screens: no per-screen restyle beyond the token remap.
- Favicon / apple-touch-icon / OG image generation from the mark.
- RTL pass of every page, Lighthouse, screenshots in `screens/`, contrast table, grep proof.
