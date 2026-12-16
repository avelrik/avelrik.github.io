import { Surface, parseColor } from "./raster.mjs";
const LIM = { maxW: 1600, maxH: 1600, maxPixels: 2e6, maxOps: 4e5, maxHeap: 1e9, maxStdout: 65536, maxFrames: 120 };
const px = (s, x, y) => [s.pixel(x, y, 0), s.pixel(x, y, 1), s.pixel(x, y, 2)];
const ok = [];
function check(name, got, want) { const pass = JSON.stringify(got) === JSON.stringify(want); ok.push([name, pass, got, want]); }

// test-raster.mjs - the drawing the runner's canvas does, checked against arithmetic
//
//   node svc2/test-raster.mjs      exits 1 if any check fails
//
// Each check states the pixel it expects and why, so a check that has never failed
// can be made to fail by changing the shape and reading the same expectation.

// triangle: right triangle (10,10)-(30,10)-(10,30). Pixel centre inside test.
let s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#ff0000"));
s.triangle(10, 10, 30, 10, 10, 30);
check("triangle inside corner", px(s, 12, 12), [255, 0, 0]);
check("triangle outside hypotenuse", px(s, 28, 28), [0, 0, 0]);
check("triangle on the vertical edge, x=10 centre 10.5", px(s, 10, 12), [255, 0, 0]);

// degenerate triangle fills nothing
s = new Surface(LIM); s.canvas(20, 20); s.clear(); s.setFill(parseColor("#00ff00"));
s.triangle(2, 2, 10, 10, 18, 18);
check("degenerate triangle fills nothing", px(s, 10, 10), [0, 0, 0]);

// transform: translate then draw the same triangle -> shifted by (5,5)
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#ff0000"));
s.translate(5, 5); s.triangle(10, 10, 30, 10, 10, 30);
check("translated triangle at +5", px(s, 17, 17), [255, 0, 0]);
check("untranslated point is empty", px(s, 12, 12), [0, 0, 0]);
s.xformPop();
check("pop with an empty stack resets to identity", s.xfIdent(), true);

// push/pop restores
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#ff0000"));
s.xformPush(); s.translate(100, 100); s.xformPop(); s.rect(2, 2, 4, 4);
check("push/pop restores the identity", px(s, 3, 3), [255, 0, 0]);

// scale + rotate compose the way the canvas does
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#ff0000"));
s.translate(20, 20); s.scale(2, 2); s.rect(0, 0, 3, 3);
check("scale about the translated origin", px(s, 21, 21), [255, 0, 0]);
check("scaled edge reaches 20+6", px(s, 25, 25), [255, 0, 0]);
check("and stops past it", px(s, 27, 27), [0, 0, 0]);

// ellipse: rx==ry must equal circle
let a = new Surface(LIM); a.canvas(40, 40); a.clear(); a.setFill(parseColor("#123456")); a.circle(20, 20, 8);
let b = new Surface(LIM); b.canvas(40, 40); b.clear(); b.setFill(parseColor("#123456")); b.ellipse(20, 20, 8, 8);
let same = true; for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (JSON.stringify(px(a, x, y)) !== JSON.stringify(px(b, x, y))) same = false;
check("ellipse rx==ry draws exactly what circle draws", same, true);

// arc: a quarter wedge from 0 to pi/2 covers the +x,+y quadrant
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#ff0000")); s.arc(20, 20, 10, 0, Math.PI / 2);
check("arc covers the +x+y quadrant", px(s, 24, 24), [255, 0, 0]);
check("arc leaves the -x-y quadrant empty", px(s, 16, 16), [0, 0, 0]);

// polygon: a square by its corners, and even-odd on a shape that crosses itself
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#00ff00"));
s.polygon([5, 5, 15, 5, 15, 15, 5, 15]);
check("polygon square inside", px(s, 10, 10), [0, 255, 0]);
check("polygon square outside", px(s, 18, 10), [0, 0, 0]);
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#00ff00"));
s.polygon([2, 2, 18, 2, 18, 18, 2, 18, 2, 2, 6, 6, 6, 14, 14, 14, 14, 6, 6, 6]);   // a square with an inner square in the same path: even-odd leaves the middle empty
let runs = 0, wasFilled = false;
for (let x = 0; x < 40; x++) { const f = px(s, x, 10)[1] > 0; if (f && !wasFilled) runs++; wasFilled = f; }
check("bowtie row has two separate filled runs (even-odd)", runs, 2);
s = new Surface(LIM); s.canvas(40, 40); s.clear(); s.setFill(parseColor("#00ff00"));
s.polygon([5, 5, 15, 5, 15, 15, 5, 15]);
runs = 0; wasFilled = false;
for (let x = 0; x < 40; x++) { const f = px(s, x, 10)[1] > 0; if (f && !wasFilled) runs++; wasFilled = f; }
check("a plain square row is one run", runs, 1);

// gradient: the fill runs from one colour to the other along the axis
s = new Surface(LIM); s.canvas(40, 10); s.clear();
s.gradient(0, 0, 39, 0, "#000000", "#ffffff"); s.rect(0, 0, 40, 10);
const g0 = px(s, 0, 5)[0], g1 = px(s, 39, 5)[0], gm = px(s, 20, 5)[0];
check("gradient left is dark", g0 < 10, true);
check("gradient right is light", g1 > 245, true);
check("gradient middle is between", gm > g0 && gm < g1, true);
s.setFill(parseColor("#ff0000"));
check("fill() clears the gradient", s.grad, null);

// pixel reads the channel asked for
s = new Surface(LIM); s.canvas(10, 10); s.clear(); s.setFill(parseColor("#336699")); s.rect(0, 0, 10, 10);
check("pixel channel 0", s.pixel(5, 5, 0), 0x33);
check("pixel channel 1", s.pixel(5, 5, 1), 0x66);
check("pixel channel 2", s.pixel(5, 5, 2), 0x99);
check("pixel off the canvas reads 0", s.pixel(-1, 5, 0), 0);

let bad = 0;
for (const [n, p, got, want] of ok) { if (!p) { bad++; console.log("FAIL " + n + "  got " + JSON.stringify(got) + " want " + JSON.stringify(want)); } }
console.log(bad === 0 ? "ALL " + ok.length + " RASTER CHECKS PASS" : bad + " of " + ok.length + " FAILED");
process.exit(bad === 0 ? 0 : 1);
