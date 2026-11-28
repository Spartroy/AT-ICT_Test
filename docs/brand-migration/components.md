# Brand components

Import from `client/src/components/brand`. Styles: `client/src/styles/brand.css` (`.at-*`, kits `kit-dark|red|cream`). Gallery: run the client and open `/brand` (dev only, has an RTL toggle).

```jsx
<Surface kit="dark" dots mark>             {/* kit: dark | red | cream; dots: texture (dark/red); mark: faint AT */}
  <Tag>Student</Tag>
  <Headline as="h1">Stop memorizing ICT. Start <b><Wavy>understanding</Wavy></b> it.</Headline>
  <CtaWhatsApp />                          {/* the only contact route: WhatsApp 0127 458 4000, word ICT */}
</Surface>
```

| Component | Notes |
|---|---|
| `Surface`, `Tag`, `Headline`, `Wavy` | kit sets `--acc`; `<b>` in a headline takes the accent; one `Wavy` word per headline |
| `CtaWhatsApp` | label + number in Absans |
| `BrandHeader`, `Avatar` | `Avatar photo` is the big circular photo (Home/About only) |
| `Card`, `StatCard`, `Chip`, `Badge` | 24px radius, 2px outline; gold only on `Badge` |
| `ProgressBar` | animates to value once, when visible |
| `RouteTimeline` | dotted route; `timeline` uses the 6px accent border |
| `Button` | variant `primary`, `secondary`, `ghost` |
| `Field`, `Input`, `Select`, `Textarea` | pill inputs, 2px border, accent focus ring |
| `Table`, `Tabs`, `Modal`, `Toast`, `EmptyState`, `Skeleton`, `SiteFooterStrip` | as named |

Tokens: `--at-red`, `--at-red-hot`, `--at-ink`, `--at-cream`, `--at-gold`, `--font-display` (JX), `--font-body`, `--font-num`, `--font-ar`. Text-safe reds: `--at-red-text` (on cream), `--at-red-text-dark` (on ink).
