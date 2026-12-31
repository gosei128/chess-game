---
name: "Chess LARPer — Grandmaster Ivory"
description: "Sunlit flat-color tactile chess club pairing warm ivory paper, pure white flat cards, 4px physical bottom lips, and Royal Cobalt uppercase actions."
colors:
  bg: "#F6F4EC"
  surface: "#FFFFFF"
  surface-2: "#EFECE1"
  border: "#DFD9C7"
  card-lip: "#CFC8B2"
  text: "#1D2432"
  muted: "#646E82"
  primary: "#3B66FF"
  primary-lip: "#2145C7"
  primary-tint: "#EBF0FF"
  secondary: "#FF8A1E"
  secondary-lip: "#CF6404"
  accent: "#14BA7A"
  accent-lip: "#0D8C5B"
  danger: "#F04452"
  danger-lip: "#BD2633"
  amber: "#FFB800"
  amber-lip: "#C98A00"
  square-light: "#F5EBD6"
  square-dark: "#B67D4B"
  board-rim: "#7D512D"
  board-slab: "#54341B"
typography:
  display:
    fontFamily: "Lilita One, Plus Jakarta Sans, sans-serif"
    fontWeight: 400
    lineHeight: 1.06
    letterSpacing: "0.01em"
  button:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontWeight: 800
    textTransform: "uppercase"
    letterSpacing: "0.045em"
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.45
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontWeight: 700
rounded:
  sm: "10px"
  md: "13px"
  lg: "16px"
  xl: "20px"
  sheet: "24px"
---

# Design System: Grandmaster Ivory

## Core Principles

1. **100% Pure Flat Color Planes**: Every card, button, badge, speech bubble, and board frame uses a single solid color fill — zero multi-stop gradients and zero glossy top-sheen overlays.
2. **Chunky 4px Tactile Lip Physics**: Interactive buttons sit on a solid `4px` darker bottom edge (`box-shadow: 0 4px 0 var(--pri-lip)`) and physically depress `4px` flush into the surface (`transform: translateY(4px); box-shadow: none`) on active press.
3. **Tonal Structural Borders**: Warm `2px solid #DFD9C7` sand borders replace heavy black comic outlines; selected states light up with a flat `#EBF0FF` Cobalt tint, `#3B66FF` border, and `#2145C7` 4px lip.
4. **UPPERCASE BOLD Actions**: Tactile buttons use `Plus Jakarta Sans` 800 weight in `UPPERCASE` with `0.045em` tracking for crisp scannability across desktop and mobile.
