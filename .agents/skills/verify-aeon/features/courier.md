# Courier and motion
## Sub-features
Open the personal note, use keyboard controls and pause decorative motion.
## How to get to it (user POV)
Open the home page. Move the pointer over the star, then click it or use Enter. Use Pause motion in the footer.
## Driving it with Playwright
Run scripts/visual.mjs. Confirm a visible note, a color change on hover, no overflow on small screens, and no running CSS animations with reduced motion or the saved pause setting.
## Gotchas
The pause button is hidden when the operating system requests reduced motion. The small click effect is pointer-only. No ledger credentials are required.
