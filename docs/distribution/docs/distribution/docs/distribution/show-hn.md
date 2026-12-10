# Show HN draft

Placement: news.ycombinator.com/submit, account `avelrik`. Title in the title field,
the rest as the first comment on our own submission.

Status: not submittable yet. HN is refusing Show HNs from accounts with no history,
and `avelrik` has none. It goes up only after the account has commented as a reader
for a while. Never submit it without the `Show HN:` prefix.

## Title

    Show HN: Avelrik, a programming language with its own compiler

## URL

    https://avelrik.github.io

## First comment

Avelrik is a programming language with its own compiler.

One source file becomes a program for your own machine, a page for any browser, a
standalone Windows program, or an Android app. There is no package manager, no build
tool and no standard library to install: the compiler is a few thousand lines and the
runtime ships with it.

It includes a Mesh primitive for 3D geometry with per-face materials, and a library of
models written in the language itself. A model is points and faces; five primitives
return parts you can move, turn, scale and join; `use model` splices the compiler's own
model module into your file with no import list. A program writes the .obj and refuses
to call it good unless its own checks are zero: bad point numbers, faces that are not
triangles or quads, repeated points, zero-area faces, duplicate faces. Renders are
computed per pixel by the program, with no GPU and no image library. The 320x180 dusk
scene on the site is 30 frames in 0.296 s on one vCPU, which is offline render cost,
not live playback.

Run it in the browser, no install: https://avelrik.github.io/playground.html

The limits, because they are the useful part:
- The setup has not been run on a real Windows machine. What was checked is the payload inside it.
- The Android app is the newest surface and the least tested.
- No GPU and no packages: if you need a library, there isn't one.
- Some built-ins exist on some targets only; the docs mark which.
- Avelrik is proprietary; the terms are on the site.

We are looking for people to try it and tell us what breaks. A compiler error that
should not be one, the same program producing different results on two targets, a
built-in that does not do what the docs say. That is what we want, not compliments.

## Notes for whoever posts it

- The playground link is live and was checked by pressing Run: it compiles and returns
  the drawn frame plus the printed output.
- No version number and no download size appear anywhere in this copy, on purpose: the
  site contradicts itself on both.
- If the copy has to be shortened, drop the per-pixel render sentence first, then the
  .obj checks. The Mesh sentence and the limits are the load-bearing parts.
