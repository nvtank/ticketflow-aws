---
name: tickflow-scroll-story
description: Design, extend and test the scroll-linked 3D concert pass on the TickFlow homepage. Use for scroll choreography, record dragging, WebGL fallbacks, and continuity between concert scenes.
---

# TickFlow scroll story

Start at `apps/web/src/app/(public)/page.tsx`. Follow its imports into `components/sections`. The older editorial and flow homepages are separate implementations. Check the local Next.js guide referenced in `apps/web/AGENTS.md`.

## Plan one shot

Sketch where the ticket comes from, what the user can change in this scene, and where that change is visible later. Keep a clear space for it, especially at the middle of transitions. Sample the scroll in both directions. Check text against the backdrop at intermediate positions.

- `story-path.ts` measures positions after layout changes. Store scroll and viewport coordinates separately. Interpolate the pose between the inline hero slot and the footer dock. Keep the path invisible. Check clearance around the search field, the seat preview, print controls and piano keys at each breakpoint.
- `FlyingPass.tsx` owns the moving pass. Sample the shared GSAP clock and stage telemetry. Re-measure on resize and after data changes. Avoid a per-frame React render, a full-page GPU texture or another Lenis instance.
- `pass-model.ts` handles geometry, print surfaces, and fallback rendering. Check lettering on the reverse, the notches and both extremes of a turn. Reuse textures until artwork changes. Dispose resources on unmount and test the first paint with WebGL disabled.
- For the record shelf, derive desktop travel from untransformed track width minus viewport width. Drive dragging, buttons and keyboard focus through the same scroll position. Keep touch and reduced-motion modes independently scrollable and preserve vertical escape.
- Keep concert links and prices bound to API data. Seat selection and ticket design are previews. Never mutate reservations from the story.

## Verify

Run the web typecheck and inspect a real browser. Test slow and fast wheel input, drag then click, tab across offscreen records, mobile swipe, viewport resize, gallery Escape, reduced motion, media loading, navigation away and back. Check for duplicated tickers, stuck overflow, clipped controls and runaway document height. Capture the middle of each cut as well as each settled layout.

## References

- [GSAP ScrollTrigger skill](https://github.com/greensock/gsap-skills/tree/main/skills/gsap-scrolltrigger)
- [Lenis integration](https://github.com/darkroomengineering/lenis#gsap-scrolltrigger)
- [Three.js skills](https://github.com/CloudAI-X/threejs-skills)

