# Design: AI Sales Platform

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; this file is the rule.

## System
- Genre: modern-minimal
- Shape of the first page: Station Sequence (landing) · app screen (dashboard and workspace)
- Theme: Wayfind · deal 2/3, seed `sales-automation-platform-operations-a9d0·20488d51·2026-11-20·r0`
- Axes: light/mono/cool · posture: committed · colourway: platform

## Tokens
`apps/web/src/app/tokens.css` is the source of truth for the landing page;
`apps/web/src/app/(app)/tokens.css` is the app-scale copy. The roles:

```css
:root {
  --color-paper: oklch(95.5% 0.006 250);  --color-paper-2: oklch(91% 0.009 250);  --color-paper-3: oklch(99.5% 0.005 250);
  --color-ink: oklch(16% 0.014 262);  --color-ink-2: oklch(29% 0.014 262);  --color-muted: oklch(47% 0.016 260);
  --color-rule: oklch(80% 0.011 250);  --color-ink-rule: oklch(34% 0.014 262);
  --color-accent: oklch(42% 0.19 264);  --color-accent-ink: oklch(99% 0.004 250);  --color-focus: oklch(42% 0.21 264);
  --font-display: "Chivo Mono", ui-monospace, monospace;  --font-body: var(--font-display);
  --radius-card: 0;  --radius-pill: 999px;  --rule-hair: 1px;  --rule-bar: 2px;
}
```

The cobalt is deliberately darker than the theme default so its paired near-white ink clears 4.5:1.

## Controls
- Primary: dark cobalt fill, near-white ink, 2px square edge, 44–52px marketing / 32–40px app.
- Secondary: transparent with a 2px ink border, same radius and height.
- Focus: 2px cobalt ring, instant, `:focus-visible` only.
- Switch: square plate, cobalt when on, a 120ms transform on the knob.

## Surfaces
- Depth is a 2px ink rule, never a shadow on a card. Bands alternate paper, tinted paper and one ink field.
- Product screenshots are framed in 2px ink, uncropped by drawn browser chrome, and labelled as demo data.
- Tables and stat rows use hairline dividers and tabular numerals.

## Motion
- Character: still, like a departure board. One 0.42s reveal on scroll, no loops, no parallax. Under reduced motion everything is visible at once.

## Exports
`tokens.css` and `hallmark.css` in `apps/web/src/app`; `tokens.css` and `hallmark-app.css` in `apps/web/src/app/(app)`. Tailwind, DTCG or shadcn blocks are added on request.
