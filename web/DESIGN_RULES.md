# Design rules

Read before any UI work. Live reference: `/design`.

## Build

1. Simplest thing that works first. Add only what the demo needs.
2. shadcn first. Check `components/ui`, then `pnpm dlx shadcn@latest add <name>`. Custom only if nothing fits.
3. Maps: mapcn (`components/ui/map`). Charts: shadcn `chart`. Icons: `lucide-react`.
4. Never hand-roll a control, icon or chart. Raw `<button>`, `<input>`, `<select>`, `<textarea>` and `<svg>` fail lint outside `components/ui`.
5. Use stock components. Restyle with tokens, not wrappers or new variants.
6. Tailwind only. No CSS files, no inline `style` except dynamic values.

## Look

7. Apple-native: calm, sleek, minimal.
8. Light by default. Dark must work too.
9. Glass only on panels floating over the map. Flat inside.
10. No boxy card grids, no card in a card, no big blurry sidebars.
11. Whitespace before borders. Borders before shadows.
12. Fonts: SF Pro for UI, SF Mono for IDs and numbers (system stack; Apple devices render SF, others fall back).

## Color

13. Graphite neutrals do the layout.
14. Status colors mean status: red critical, amber watch, green cleared. No blue anywhere.
15. Signal orange only for Storm mode and the landing page.
16. Always pair color with an icon or a word.

## Copy

17. Labels are 1 to 3 words. Buttons are a verb, plus an object if needed.
18. Numbers over sentences: `4/9`, `42k`, `0.88`.
19. No helper paragraphs. No text that restates a badge.
20. One empty-state sentence, one action.

## Less clutter

21. At most three floating panels: queue, detail, query bar.
22. One primary button per surface.
23. At most 2 badges per row and 4 legend items.
24. Map popups show a name and one fact. The rest goes in the detail card.
25. Extra detail goes in a hover card, tab or tooltip.

## Behavior

26. Every AI claim links to its source.
27. Approve acts at once with an Undo toast. Use a dialog only for bulk actions.
28. Every data panel has loading (Skeleton), empty (Empty) and error (Alert) states.
29. Motion: 150 ms colors, 200 ms panels. Nothing pulses except the AI strip while the agent runs.
30. Check 1440 and 390 widths before calling a screen done.
