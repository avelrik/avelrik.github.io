# Avelrik language spec (v0.1)

English keywords only. Comments start with `#` or `//`. Statements end at a newline or `;`.

## Types
`int` (64-bit native, 53-bit exact in JS), `float` (64-bit), `bool`, `str`, arrays `[T]`, maps `map[K, V]`, and `struct` types. `void` is for functions with no result.
`int` converts to `float` automatically; `float` to `int` needs `int(x)`.

## Variables
`let x = 1` cannot change. `var x = 1` can. Types are inferred; write `let a: [int] = []` for empty arrays.
Top-level `let`/`var` are globals that functions can read and write (if `var`).

## Functions and structs
```
fn area(w: float, h: float) -> float { return w * h }
struct Point { x: float, y: float }
let p = Point { x: 1.0, y: 2.0 }
p.x += 1.0
```
Structs and arrays are references: passing one to a function shares it.

## Statements
`if / else if / else`, `while`, `for i in 0..n` (end exclusive), `for x in array`, `break`, `continue`, `return`.
Operators: `+ - * / %`, `== != < > <= >=`, `and or not` (also `&& || !`). `int / int` truncates toward zero. `%` is ints only.

## Strings
`"Hello {name}, {1 + 2}"` interpolates any int, float, bool or str expression. `+` joins two strs. Floats print with 6 decimals (use `fmt(x, 2)`). Escapes: `\n \t \r \0 \" \\ \{`.

## Built-ins (both backends)
`print(...)`, `len(a|s|m)`, `push(a, x)`, `pop(a)`, `str(x)`, `int(x)`, `float(x)`, `sqrt sin cos exp log floor pow abs min max`, `substr(s, a, b)`, `fmt(x, digits)`, `clock()` (seconds), `rss_kb()`, `random()`, `exit(code)`, `assert(cond, msg)`.

Integer bit operations: `band(a, b)`, `bor(a, b)`, `bxor(a, b)`, `shl(a, n)`, `shr(a, n)`, on 32-bit unsigned values, the same on all three backends.

Handing a file to the user: `download_text(name, text) -> bool` and `download_bytes(name, [int]) -> bool`. On the native and Node builds they write the file and return true; in a browser build they offer it as a download. That is how a program in the playground saves the model it just built.

### Function values
A function type is written `fn(int, str) -> bool` (`-> void` is the default when there is no result). A named function used without parentheses is a value of its type, so it can be stored in a `let`, passed as an argument, put in a struct field or in an array, and called through a variable.

```avelrik
fn double(x: int) -> int { return x * 2 }
fn apply(f: fn(int) -> int, v: int) -> int { return f(v) }

let f: fn(int) -> int = double
print(f(21), apply(double, 5))      # 42 10
```

### What a closure promises about its captures
A `var` is captured by reference. The closure and the enclosing function share one variable, so a later write is visible to the closure, and two closures created in the same call see the same variable. A `let` is captured by value, because it can never change, so copying it and sharing it are the same thing. This is the rule JavaScript programmers already assume, and it is the promise this language makes.

```avelrik
fn counter() -> fn() -> int {
  var n = 0
  return fn() -> int { n = n + 1; return n }
}
let c = counter()
print(c(), c(), c())        # 1 2 3
```

An anonymous function is written the same way without a name, and that is how a closure is made: `fn(x: int) -> int { return x + n }` captures `n` from the enclosing function.

```avelrik
fn adder(n: int) -> fn(int) -> int {
  return fn(x: int) -> int { return x + n }
}
let add5 = adder(5)
print(add5(3))              # 8
```

Limits, stated rather than implied:
- A value can only be called through a plain variable: `f(3)` works, `ops[0](3)` and `m.step(3)` do not, so assign to a `let` first.
- A closure cannot be created inside another closure, and a closure cannot call itself by name.
- No method values taken off a struct (`obj.method`).
- The AST optimizer walks closure bodies: a name a closure reads counts as used (so a binding only a closure reads is not dropped as dead) and a name a closure writes counts as modified (so it is not hoisted past a capture). The one thing it refuses to do is inline a function that builds a closure, because inlining would move the closure node into a scope where the captured names mean something else.
- Function values run on the WASM backend too: a value is a 16-byte cell holding a table index and an environment pointer, every function that can be held in a variable gets a one-line wrapper whose first parameter is the environment, and a call through a value is `call_indirect` against the cell. Closures run there too: the environment holds a copy of each immutable capture and a pointer to a box for each captured `var`, so the closure and its enclosing function read and write the same cell.
- C emits one typedef per signature, a `{code, env}` pair per value and real function pointers underneath; JS uses plain function references, so its closures are JS closures; WASM uses a table, `call_indirect` and a 16-byte cell per value.

### AI calls
`ask(prompt) -> str`, `ask_int(prompt) -> int`, `ask_float(prompt) -> float`, `ask_bool(prompt) -> bool`. The typed ones retry up to three times until the answer parses.

Both backends have them. On `--target js` the runtime does one `fetch` per call and the function is async (the async is inferred, so a function that reaches `ask` becomes async on its own). On the native backend the call is one blocking request: winhttp on Windows, curl on the plain C build.

Configuration is by environment variable, because a compiled program must not carry a secret:
- `AVELRIK_AI_KEY` the API key. No default; without it the request goes out unauthenticated and a real endpoint answers 401.
- `AVELRIK_AI_MODEL` default `gemini-3.1-flash-lite`.
- `AVELRIK_AI_URL` overrides the whole endpoint. Default `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`.

```avelrik
let legs = ask_int("How many legs does a spider have?")
print("legs:", legs)
```

Limits: the request and the response reader are Gemini's shape (`contents[].parts[].text` in, `candidates[].content.parts[].text` out), so an OpenAI-shaped endpoint needs a second reader (planned). No streaming, no conversation history, no images, no tool calls. One fixed timeout (60 s) and no retry on a network error. The JS side reads `globalThis.AVELRIK = {url, model, key}` instead of the environment. Tests: `tests/run.js` runs the same program against a mock endpoint on both backends, `tests/windows/run.js` runs the exe against a mock through winhttp under wine, and `tests/ai/live.js` / `tests/ai/live_c.js` make real model calls by hand.

### Maps
`map[K, V]` where `K` is `str` or `int` and `V` is any supported type, including structs, arrays and other maps. Built-ins: `map_new()` (needs a declared type), `map_set(m, k, v)`, `map_get(m, k)`, `map_has(m, k)`, `map_del(m, k)`, `map_keys(m)` (returns `[K]`), and `len(m)`.

```avelrik
let counts: map[str, int] = map_new()
for w in ["star", "moon", "star"] {
  map_set(counts, w, map_get(counts, w) + 1)
}
print(len(counts), map_get(counts, "star"), map_has(counts, "moon"))
```

Limits, stated rather than hidden:
- `map_new()` cannot infer its types, so a map is always declared: `let m: map[str, int] = map_new()`. A bare `let m = map_new()` is a compile error that says so.
- `map_get` on a missing key returns the value type's zero: `0`, `0.0`, `false`, or the empty string. For struct, array and enum values the C backend gives a zeroed value and the JS backend gives `null`, so call `map_has` first when the value is one of those.
- Iteration order is not part of the language: C walks hash slots, JS walks insertion order. Sort `map_keys(m)` if the output has to match between backends.
- `m[k]` indexing is not supported; use `map_get`. There are no map literals.
- Maps run on the WASM backend through host imports: the map itself lives in a registry inside the Node host and the program holds an integer handle, so a WASM map is not a structure in linear memory. Tests: `tests/programs/maps.avk` and `maps_stress.avk` print identical output on all three backends.

Web built-ins, accepted by `--target js` and `--target wasm` and rejected by `--target c`: `dom_text(id, s)` writes a string into the text of the element with that id; `dom_value(id)` returns the value of an input element as a string. They are the only DOM access the language has: no attributes, no events, no canvas calls from these two functions.

## Modules (`use name`)
`use model` at the top of a program splices a standard module into it. A module is a `.avk` file in the compiler's own `lib/` directory, so `use model` reads `lib/model.avk`; a module that uses another module is loaded first, and a module used twice is loaded once. Nothing is copied, there is no search path, and the declarations arrive in scope with no import list.

```avelrik
use model

var parts: [Part] = []
push(parts, box(0.28, 0.030, 0.045))
let asm: Assembly = assemble(parts)
let model: Mesh = export_and_check(asm, "models/guard.obj")
```

Two modules ship with the compiler. `model` is the whole 3D factory described in the next section. `nativefile` adds the three calls that need a disk: `load_obj(path)`, `anim_load(path)` and `frame_png_fast(path)`.

Limits: standard modules only. There is no `use "some/file.avk"`, no namespace, no version and no module of your own. A module's `test` blocks stay in the module, so `avelrik test lib/model.avk` runs the library's tests and a program that uses the module does not.

## 3D models, rigs and animation (`use model`)
A model is not a picture. It is points and faces, and this language builds one, poses it, animates it and hands the file over. All of it is written in Avelrik and ships in `lib/model.avk`; the programs in `models/` are a few dozen lines each.

### Points and faces
A point is three numbers: `V3 { x, y, z }`. A part is a name, a list of points, and a list of faces, each face a list of 3 or 4 point numbers counting from 1.

```avelrik
var verts: [V3] = []
push(verts, v3(0.0, 0.0, 0.0))
push(verts, v3(1.0, 0.0, 0.0))
push(verts, v3(0.0, 1.0, 0.0))
var faces: [[int]] = []
push(faces, [1, 2, 3])
let tri: Part = Part { name: "triangle", verts: verts, faces: faces }
```

### The primitives
Five of them, each returning its own `Part` with its own points:
- `blade(wide, narrow, length, thick)`: wide at the bottom, narrow at the shoulder, a ridge down the centre.
- `box(hx, hy, hz)`: eight points.
- `cylinder(radius, y_top, y_bot, seg)`: a circle on top and a circle at the bottom, joined.
- `sphere(radius, cy, seg, rings)`: circles stacked on top of each other, each smaller than the one before.
- `frustum(r_bot, r_top, y_bot, y_top, seg, loops)`: the tapered tube a limb needs, with `loops` circles in between, so an elbow or a knee has geometry to bend instead of pinching.

`move_part`, `spin_x`, `spin_y`, `spin_z`, `scale_part` and `join` place and combine them, and `assemble(parts)` puts every part's points into one list and counts every face from 1.

### The writer, and the check
`obj_write(path, mesh)` writes a `.obj` of `v x y z` lines and `f a b c` lines and nothing else, and `obj_text(mesh)` is the same text in memory. `obj_parse(text)` reads one back. `check_mesh` counts what makes a model wrong: a face pointing at a point that does not exist, a face that is not 3 or 4 points, the same point twice in one face, a face with no area, and the same face twice. `check_passes(check)` is true when all five counts are zero, and `export_and_check(asm, path)` writes the file and then checks what it wrote.

### Drawing it
`paint_studio(w, h)` or `paint_dusk(w, h)` fills the frame; `make_cam(eye, target, up)` and `focal_for(h, fov)` set the view; `draw_model(mesh, cam, focal, key, fill, r, g, b, tint, shine)` projects every point and lights every face by its own normal against one key light and one fill, so each plane gets its own tone. `ground_shadow` and `vignette` finish the frame and `save_frame(path)` writes it as a PNG. The PNG encoder is in the library too: chunks, CRC32, adler32 and a zlib stream, in Avelrik.

### The rig
`rig_new()` makes a skeleton and `rig_add(rig, name, parent, x, y, z)` adds a joint at its rest position and returns its number. `bind_parts(parts, joints)` says which joint each part belongs to, `rig_solve(rig)` turns joint angles into a `Skeleton`, and `deform(mesh, bind, skeleton)` moves every point with its joint. Angles are degrees around the joint, and a child joint inherits its parent's rotation.

### The animation file
`anim_new(name, fps, frames)`, `anim_from_rig(anim, rig)`, `anim_key(anim, frame, joint, rx, ry, rz)` for each pose, and `anim_pose(anim, frame)` for the skeleton at any frame, interpolating between keys. `anim_text(anim)` and `save_anim(path, anim)` write it and `anim_parse(text)` reads it. The format is plain text, so a person can read and edit it:

```
avelrik-anim 1
name walk
fps 30
frames 24
joint 0 root -1 0.0000 0.9500 0.0000
key 0 8 -32.000 0.000 0.000
```

### The polygon budget
`spec_box`, `spec_cyl`, `spec_sphere` and `spec_blade` describe a body without building it. `model_faces(specs, detail)` counts what that body would cost at a detail level from 1 to 4, `build_specs(specs, target)` builds the same body at the highest level that fits under a target face count, and `budget_report(built)` says which level it picked. That is how one description becomes a 240-face figure for a phone and a 900-face one for a still.

### Handing the file over
`save_model(path, mesh)`, `save_frame(path)` and `save_anim(path, anim)` are `download_text` and `download_bytes` underneath, so the same line writes a file on the native and Node builds and offers it as a download in the browser playground. `frame_png_fast(path)` in `nativefile` uses the native PNG encoder instead, which compresses the frame; it needs a disk, so it is native and Node only.

Limits, stated rather than implied: a point is a float and a face is a triangle or a quad, so there is no normal, no texture coordinate, no material and no smoothing group, and the `.obj` writer writes `v` and `f` lines only. A joint rotates, it does not translate or scale. The library's PNG encoder writes stored deflate blocks, so a frame is bigger than a normal encoder would make it. A rig has no inverse-kinematics solver and no constraints: `anim_pose` interpolates angles between keys and that is all.

## Tests
`test "name" { assert(1 + 1 == 2) }` blocks are skipped by `run` and executed by `avelrik test`.

## Async
```
async fn add(a: int, b: int) -> int { return a + b }
let p = add(1, 2)          # starts now, holds a promise
let a = await p            # suspends until it resolves
```
`async fn` declares a function that returns a promise; `await` unwraps one. A call to an async function has an internal promise type: it can be assigned to a `let`, passed around, and awaited later, but it cannot be a declared type and cannot be printed. Starting two calls before awaiting either runs them concurrently. `await` is also allowed at the top level.

`sleep(ms)` is an async built-in that resolves after that many milliseconds, which is how the concurrency test shows two waits overlapping instead of adding up.

Backends: async runs on the JS backend only, where it compiles to real promises and `await`. The C backend refuses with "async functions need the JS backend: build with --target js", and the WASM backend refuses with the standard unsupported-feature error. Functions that call the AI built-ins (`ask` and friends) are still coloured async automatically, as before.

## Traits
```
trait Shape {
  fn area(self) -> float;
  fn label(self) -> str;
}
struct Circle { r: float }
impl Shape for Circle {
  fn area(self) -> float { return 3.14159265 * self.r * self.r }
  fn label(self) -> str { return "circle" }
}
```
A trait declares method signatures; `self` is the receiver and its type comes from the `impl`. An `impl Trait for Struct` block must implement every method the trait declares, with matching parameter and return types, or the program does not compile.

Calling a method on a struct value dispatches statically: `c.area()` becomes a direct call. When the value is typed as the trait (`let s: Shape = Circle { r: 1.0 }`, or a parameter declared `s: Shape`), the value is boxed as a data pointer plus a method table and the call goes through that table. Boxing happens automatically where a struct is assigned, passed or returned into a trait-typed slot.

Limits: traits cover methods only (no associated types, no default method bodies, no trait inheritance, no trait objects inside arrays). The WASM backend does static dispatch only; a trait-typed value there is a clear compile error.

## Optimizer (C backend)
Before emitting C, the checked AST runs through five passes: constant folding and propagation (immutable `let` bindings of literals are substituted into their uses), dead code elimination (statements after `return`/`break`/`continue`, unused literal bindings, `if false` branches, `while false` loops), inlining (functions whose body is a single `return` expression, called with literal arguments), loop-invariant hoisting (`let` bindings inside a loop whose value does not depend on the loop variable or anything the loop assigns), and strength reduction (`x * 2^k` becomes a shift, `x * 1`, `x * 0`, `x + 0`, `x - 0` simplify).

`avelrik build --target c --no-opt` turns it off. `tests/opt/run.js` checks that each pass changes the generated C and that every test program still prints exactly what the JS backend prints. Measured effect on the benchmark suite: none, within noise - see BENCHMARKS.md.

## WASM target (`avelrik build f.avk --target wasm`, `avelrik run f.avk --wasm`)
A third backend emits WebAssembly text from the same checked AST as the C and JS backends, assembles it to a real `.wasm` binary with wabt, and runs it in a small Node host (`runtime/wasm_host.js`). Every program in `tests/programs` prints exactly the same output under WASM as under C and JS, and `tests/wasm/run.js` checks that against the `.out` files rather than trusting it.

Supported: `int`/`bool` (i64), `float` (f64), `str`, arrays of any supported type (including arrays of arrays, of structs and of enums), structs, enums with payloads and `match` with exhaustiveness, field and index access with bounds checks, `push`/`pop`, `for i in a..b`, `for x in array`, `while`, `if`/`else`, `break`, `continue`, functions, recursion, generics, globals, `print`, `str`, `int` (including `int(str)`), `float` (including `float(str)`), `fmt`, `len`, `substr`, `sqrt`, `sin`, `cos`, `exp`, `log`, `pow`, `floor`, `abs`, `min`, `max`, `clock`, `random`, `exit`, `assert`, string `+`, `==`, `!=` and ordering. `dom_text` and `dom_value` are supported: they compile to the imports `env.dom_text` and `env.dom_value`, which the host supplies. Every user function is exported from the module by name, so a page can call any of them (a user function named `main` is called by the module's own `main` entry point rather than exported twice).

Not supported yet, rejected at compile time with `X is not supported by the wasm backend yet (line N)`: the canvas/web built-ins, `ask` and the AI calls, `rss_kb`, and every media or file-writing call (`image_write`, `wav_write`, the ffmpeg functions). The backend refuses rather than emitting a module that would misbehave.

Memory model: every value occupies an 8-byte slot, except a function value, which is a pointer to a 16-byte cell holding a table index and an environment pointer. A closure's environment is its own block: one 8-byte slot per capture, holding the value for an immutable capture and a pointer to a heap box for a captured `var`. Strings are a pointer to `[len: i32][bytes]`; arrays are `[len: i32][cap: i32][slots...]`; structs are a block of slots, one per field in declaration order; an enum value is `[tag: i32]` followed by its variant's payload slots. Static string data starts at 1024 and the host heap at 65536. The host allocator is a bump allocator with no GC: WASM programs grow memory and never free it, so a long-running WASM program that allocates in a loop will keep growing.

## Windows target (`avelrik build f.avk --target windows`, `avelrik run f.avk --windows`)

The program is compiled to C exactly as `--target c` does, then that C is built by a mingw-w64 cross compiler into a standalone x86-64 console `.exe`:

```
node bin/avelrik.js build examples/hello.avk --target windows -o hello.exe
# built hello.exe (59392 bytes, x86-64 PE, C file: hello.exe.c)
```

The compiler looks for a cross compiler in this order: `AVELRIK_MINGW` (a directory holding `x86_64-w64-mingw32-gcc`, or the binary itself), then `x86_64-w64-mingw32-gcc` on `PATH`, then `~/.avelrik/toolchains/llvm-mingw-*/bin/`. `scripts/fetch-windows-toolchain.sh` downloads llvm-mingw there (84 MB, no root). The link line is `-O3 -fwrapv -static -lm -lpsapi`, so the result needs no DLL beyond the Windows system ones.

The runtime has two Windows branches, both in the C prelude: `clock()` uses `QueryPerformanceCounter`, and `rss_kb()` uses `GetProcessMemoryInfo` (working set) instead of `/proc/self/statm`. Everything else - the GC, strings, arrays, bounds checks, traits, generics, enums - is the same C.

`avelrik run f.avk --windows` builds the `.exe` and runs it under wine when one is found (`AVELRIK_WINE`, `wine` on `PATH`, or `~/.avelrik/toolchains/wine-*/bin/wine`; `scripts/fetch-wine.sh` fetches a portable one). Wine is used only for testing on a Linux machine; the `.exe` itself is an ordinary Windows binary.

One honest difference: Windows writes CRLF on stdout, so the bytes differ from the Linux build by line endings. `tests/windows/run.js` compares the text with line endings normalised and says so.

## Android target (`avelrik build f.avk --target android -o app.apk`)

One command builds a signed APK that runs the Avelrik program as a native app:

```
node bin/avelrik.js build examples/android_demo.avk --target android -o demo.apk
# built demo.apk (33295 bytes, package com.avelrik.app, arm64-v8a 31336 bytes, x86_64 30952 bytes)
```

The chain, all of it local:

1. the program is compiled to C, with its entry point renamed `avelrik_main`;
2. the NDK's clang builds `lib/<abi>/libavelrik.so` for `arm64-v8a` and `x86_64` from that C, `runtime/android/activity.c` and the NDK's `android_native_app_glue.c`, linked against `-landroid -llog -lm`;
3. `runtime/android/activity.c` is a NativeActivity: it starts `avelrik_main` on a thread with stdout on a pipe, reads what the program prints, and draws it on the window with the baked 6x11 font in `runtime/android/font.h` (an Android native app has no text stack of its own, and there is no Java here at all);
4. `aapt2 link` builds the APK from a generated manifest that points at `android.app.NativeActivity` with `android:hasCode="false"`, so there is no `classes.dex`;
5. `zip` adds the two `.so` files, `zipalign` aligns them, `apksigner` signs with a debug key that `keytool` creates on the first build.

Toolchain discovery: `AVELRIK_NDK`, `AVELRIK_BUILD_TOOLS`, `AVELRIK_ANDROID_JAR`, then `~/.avelrik/toolchains/android-ndk-*`, `android-14` (build-tools 34) and `android-34/android.jar`. `scripts/fetch-android-sdk.sh` downloads all three (NDK r27c, build-tools 34, platform 34) into that directory, no root, no Android Studio. `java` on PATH is needed for `apksigner`.

minSdkVersion 24, targetSdkVersion 34. `tests/android/run.js` checks the built APK: manifest and SDK levels, launchable NativeActivity, no dex, both ABIs, the ELF header of the library (64-bit ARM), its exported `ANativeActivity_onCreate` and `avelrik_main`, that it links only Android system libraries, that the signature verifies, that the exact C inside the app prints what `avelrik run` prints, and that the drawing code paints real pixels.

## Canvas built-ins (the web target, and the native target with --gui)
`canvas(w,h) clear() fill(css) rgb(r,g,b) rect circle line text image key("ArrowLeft") mouse_x() mouse_y() gray() record(seconds) frame(fnName)`.
`frame(update)` calls `fn update(dt: float)` every animation frame.

Natively, `avelrik build app.avk --target c --gui` (or `--target windows --gui`) implements the same built-ins in `runtime/windows/gui.c`: `canvas(w,h)` allocates a frame buffer, `frame(update)` opens a Win32 window and runs the message loop, the drawing calls write into that buffer, and each frame is blitted to the window with `StretchDIBits`. `key(name)` reads WM_KEYDOWN/WM_KEYUP state, so a held key stays down; `mouse_x()`/`mouse_y()` follow WM_MOUSEMOVE. A Windows GUI build links with `-mwindows`, so it opens no console window behind the game.

Mouse buttons and hit testing: `mouse_down(b) -> bool` is true while button `b` is held, `mouse_clicked(b) -> bool` is true for the one frame the button went down (0 = left, 1 = right, 2 = middle). The window captures the mouse on press and releases it on release, so a drag that leaves the window keeps reporting until the button comes up. `hit_rect(px, py, x, y, w, h) -> bool` is the point-in-rectangle test every menu and button needs, and `mouse_in(x, y, w, h)` and `clicked_in(x, y, w, h)` are the same test against the pointer position and against a left click this frame. The rectangle is half-open: `px` from `x` up to but not including `x + w`.

Window and frame pacing: `window_title(s)` sets the title (the default is `Avelrik`), `fullscreen(on)` switches the window between a normal window of the canvas size and a borderless window covering the whole monitor, and `vsync(on)` (on by default) waits for the display with `DwmFlush` at the end of each frame; if the desktop compositor refuses, the loop sleeps 8 ms instead. The frame buffer is stretched to the client rectangle, so a fullscreen window fills the screen instead of leaving a small picture in the corner.
Images: `image(path, x, y, w, h)` is the same call the web canvas has (load on first use, then draw scaled into the rectangle). Native builds also have `image_load(path) -> int` (a handle, -1 when the file cannot be read), `image_width(h)`, `image_height(h)`, `image_draw(h, x, y)`, `image_draw_scaled(h, x, y, w, h, flip_x, flip_y)` and `image_tint(r, g, b, a)` with `a` from 0 to 1 (it multiplies the later image draws; `1.0` is untouched). A file is decoded once and kept by path, and every draw is one blit: nearest-neighbour scaling, source-over alpha, one pass over the destination pixels.
Sprite sheets: `image_draw_part(h, sx, sy, sw, sh, x, y, w, h, flip_x, flip_y)` draws one rectangle of the image (one frame of a sheet) into a destination rectangle, and `image_draw_rot(h, cx, cy, w, h, degrees, flip_x, flip_y)` draws the whole image rotated clockwise around the point (cx, cy). Rotation maps every destination pixel back to a source pixel, and a quarter turn is snapped to exact, so a 90 degree rotation is pixel-exact.
Sound: `sound_load(path) -> int`, `sound_play(h, volume)`, `sound_loop(h, volume)`, `sound_stop(h)`, `sound_playing(h) -> bool`, `sound_volume(h, volume)`. Volume runs 0 to 1. There are eight channels; each play takes a free one and steals the oldest when all are busy. WAV only: uncompressed PCM, 8 or 16 bit, mono or stereo, any sample rate (resampled to 44.1 kHz stereo when loaded). A window build plays through waveOut and refills the device buffers from the frame loop; with no sound device the program runs silently and says so once. The offscreen build writes everything the mixer renders to a WAV when `AVELRIK_AUDIO_DUMP` names a path, which is how the samples are checked. `runtime/windows/image.c` is a real inflate plus PNG reader: 8-bit RGB or RGBA, no interlacing, no palette; anything else is refused with a message naming what was found. Without `--gui` the native target rejects the canvas built-ins with a clear error.
Compiling the same file with `-DQ_GUI_OFFSCREEN` opens no window: `frame()` runs a fixed number of 1/60 s steps and writes each frame as a PPM, controlled by `AVELRIK_FRAMES`, `AVELRIK_KEYS` (scripted key state), `AVELRIK_MOUSE` (`"x,y"` pointer position), `AVELRIK_CLICKS` (`"3,7"`: a left click on frames 3 and 7, counting from 1) and `AVELRIK_OUT` (output prefix). That is how the drawing, the keys and the mouse path are checked without a display.

Files: `file_read(path) -> str` (empty string when the file cannot be read), `file_write(path, text) -> bool`, `file_append(path, text) -> bool`, `file_exists(path) -> bool`, `file_delete(path) -> bool`. They are plain stdio on the C backend and the Node `fs` module on the JS backend, and the web (WASM) target rejects them with a clear error, because a page has no file system. A save file is `file_write("save.txt", text)`; there is no sandbox, so a path is whatever the program writes.

Embedded assets: `avelrik build game.avk --target windows --gui --embed assets/ship.png,assets/beep.wav -o game.exe` writes each file's bytes into the generated C as a byte table, and the image and sound loaders look a name up in that table before they touch the disk. So `image_load("ship.png")` and `sound_load("beep.wav")` work with no files beside the `.exe`, and the same program still runs from a directory full of files. A name matches either the exact path given to `--embed` or its file name. Nothing is compressed, so the `.exe` grows by the size of the assets, and `--embed` is refused for the web target.
AI: `ask(prompt) -> str`, `ask_int`, `ask_float`, `ask_bool` (re-asks up to 3 times until the answer parses). Default endpoint is a local Ollama server (`http://localhost:11434/api/generate`, model `llama3.2`); set `globalThis.AVELRIK = { url, model, key }` before the program to use any OpenAI-compatible `/chat/completions` endpoint. Functions that call `ask` become `async` automatically.

## Media library (native C and Node; not the browser). Needs ffmpeg.
`video_trim(in,out,start,end) video_speed(in,out,factor) video_gif(in,out) video_audio(in,out) video_frame(in,out,at) video_title(in,out,text,seconds) video_join(a,b,out) video_testsrc(out,seconds,w,h) video_from_frames(pattern,out,fps) image_resize(in,out,w,h) image_gray image_blur(in,out,radius) ffmpeg("raw args") ai_image(prompt,out)`.
All return `bool` (true = ffmpeg succeeded) except `ffmpeg` which returns the exit code. `ai_image` fetches from the free pollinations.ai web service (no key; availability and terms are theirs).

## Errors
Compile errors give a line number and a plain message. Runtime errors (index out of range, division by zero, pop of empty array, failed assert) stop the program with exit code 1 on both backends. `--unsafe` removes bounds and zero checks in the C backend.

## Media (native and Node)
`ffmpeg(cmd)` and the `image_*`/`video_*` helpers shell out to ffmpeg.
`image_write(path, w, h, pixels)` takes a flat `[int]` array of `w*h*3` RGB values (0-255) and writes the file itself: a real PNG (IHDR/IDAT/IEND chunks, CRC32, a zlib stream with stored deflate blocks) or, for a `.ppm` path, a binary PPM. Native only: it is C code, so `--target js` rejects it. `wav_write(path, rate, samples)` writes a 16-bit mono PCM WAV from an `[int]` array of samples (native only). It is how `examples/film_audio.avk` makes the film's music bed and sound effects.
Animated output is a loop of `image_write` calls to `f_0000.ppm`, `f_0001.ppm`, ... followed by `video_from_frames(pattern, out.mp4, fps)`. See `examples/art.avk` and `examples/anim.avk`.

## Generics
```
fn max_of<T>(a: T, b: T) -> T { if a > b { return a } return b }
fn total<T>(xs: [T]) -> T { var s = xs[0] for i in 1..len(xs) { s = s + xs[i] } return s }
```
A function may declare type parameters after its name. Each call works out the type from the argument types and compiles one copy of the function for that type (monomorphization, like C++ templates), so `max_of(3, 9)` and `max_of("a", "b")` become two separate C functions. The body is type checked separately for every instantiation, so a type that cannot do what the body asks is a compile error at the call site. Array types work too: `[T]` becomes `[int]`, `[str]`, and so on. Generic structs and trait constraints are not implemented yet.

## Enums and match
```
enum Shape { Circle(r: float), Rect(w: float, h: float), Point }
let s = Shape.Circle(2.0)
match s {
  Shape.Circle(r) => { print("circle", r) },
  Shape.Rect(w, h) => { print("rect", w * h) },
  Shape.Point => { print("point") }
}
```
An enum is a set of variants; a variant may carry named fields. Values are built with `Name.Variant(...)` and a variant without fields is used bare (`Shape.Point`). `match` takes an enum value and one arm per variant, or `_` to catch the rest. The checker proves the match is exhaustive: every variant must have an arm or a `_` must be present, otherwise it is a compile error that names the missing variants. Duplicate arms, arms after `_`, and matching the wrong enum are also compile errors. Bindings in an arm are scoped to that arm.
Enum values are not comparable with `==`; use `match`. In C an enum is a tagged union (`int32_t tag` plus a union of the payload structs) allocated like a struct; in JavaScript it is `{tag, v}`.

## Memory (native)
The C backend uses a **conservative mark-sweep garbage collector**: stop-the-world, single thread. It scans the C stack, registers and the program's global variables for anything that looks like a pointer into a heap object, marks what it can reach, and frees the rest. A collection runs after the program has allocated max(32 MB, live size) since the last one.
Costs, measured and unmeasured:
- Allocation-heavy code is about 2x slower than leaking everything (churn test: 1.44 s vs 0.69 s). Code that allocates little (fib, mandelbrot, collatz, sieve) is unchanged within noise.
- Pauses grow with the live heap (each collection sorts the object table and scans all live non-atomic objects). Not suited to hard real-time or 60 fps games that keep hundreds of MB alive.
- Conservative means an integer that looks like a pointer can keep garbage alive. Memory is not returned to the OS promptly.
- Strings and arrays of int/float/bool are not scanned (they hold no pointers).
`--no-gc` builds the old mode: nothing is freed until exit. `rss_kb()` returns the process resident memory in KB (native), or Node's RSS on the JS backend (0 in the browser).
The JS backend uses the JavaScript engine's own garbage collector.
