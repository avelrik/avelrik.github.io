'use strict';
const { isArr, elOf, isMap, mapKV, isFn, fnSig, isNum, QError } = require('./compiler');
const IMG_C = require('./img_c');
const AI_C = require('./ai_c');
const DL_C = require('./dl_c');

const mangle = n => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? 'v_' + n : 'v_u' + [...n].map(c => c.codePointAt(0).toString(16)).join('_');
const fnName = t => { const [ps, ret] = fnSig(t); return 'F_' + (ps.length ? ps.map(tn).join('_') : 'v') + '_' + tn(ret); };
const tn = t => t === 'int' ? 'int' : t === 'float' ? 'float' : t === 'bool' ? 'bool' : t === 'str' ? 'str' : t === 'void' ? 'void' : isArr(t) ? 'A_' + tn(elOf(t)) : isMap(t) ? 'M_' + tn(mapKV(t)[0]) + '_' + tn(mapKV(t)[1]) : isFn(t) ? fnName(t) : 'S_' + mangle(t);
const ct0 = t => t === 'int' ? 'int64_t' : t === 'float' ? 'double' : t === 'bool' ? 'bool' : t === 'str' ? 'Str' : t === 'void' ? 'void' : isArr(t) ? tn(t) + '*' : isMap(t) ? tn(t) + '*' : isFn(t) ? tn(t) : tn(t) + '*';
const cstr = s => {
  const b = Buffer.from(s, 'utf8');
  let o = ''; for (const x of b) o += '\\' + x.toString(8).padStart(3, '0');
  return `((Str){"${o}",${b.length}})`;
};

const PRELUDE = `#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <time.h>
typedef struct { const char* p; int64_t n; } Str;
static long q_line = 0;
// Which file that line belongs to: an index into q_file_tab, or -1 for the
// program itself. A runtime error inside a module has to name the module: its
// line numbers do not exist anywhere in the file the person wrote.
static const char** q_files = 0;
static int q_file_n = 0;
static int q_fl = -1;
static void q_fatal(const char* m){ fflush(stdout); if (q_line > 0 && q_fl >= 0 && q_fl < q_file_n) fprintf(stderr, "%s: line %ld: %s\\n", q_files[q_fl], q_line, m); else if (q_line > 0) fprintf(stderr, "runtime error at line %ld: %s\\n", q_line, m); else fprintf(stderr, "runtime error: %s\\n", m); exit(1); }
// ---- recursion depth ------------------------------------------------------
// Every user function enters here and leaves on the way out (including on a
// tail call, which decrements before the call so a tail-recursive loop keeps
// working). The counter, not the C stack, is what stops runaway recursion: the
// same limit is used by the page backend, so a program behaves the same in the
// playground as it does installed.
#define Q_MAX_DEPTH 5000
static int64_t q_depth = 0;
static void q_depth_enter(void){ if (++q_depth > Q_MAX_DEPTH) q_fatal("recursion too deep (limit 5000)"); }
static void q_depth_leave(void){ if (q_depth > 0) q_depth--; }
/* Memory: conservative mark-sweep garbage collector (stop-the-world, single thread).
   Roots: the C stack, registers (setjmp) and the program's global variables. Build with --no-gc for the old leak-until-exit mode. */
#ifdef QNOGC
static void* q_gcalloc(size_t n, int atomic){ (void)atomic; void* p = calloc(1, n ? n : 1); if (!p) q_fatal("out of memory"); return p; }
static void q_root(void* p, size_t n){ (void)p; (void)n; }
static char* q_stack_base;
#define q_gc_collect() ((void)0)
#else
#include <setjmp.h>
typedef struct { char* p; size_t n; unsigned char mark, atomic; } QObj;
static QObj* q_objs; static size_t q_nobj, q_capobj;
static size_t q_since, q_thresh = 32u << 20, q_live, q_ncollect;
static char* q_stack_base;
static struct { void* p; size_t n; } q_roots[512]; static int q_nroots;
static void q_root(void* p, size_t n){ if (q_nroots < 512) { q_roots[q_nroots].p = p; q_roots[q_nroots].n = n; q_nroots++; } }
static QObj** q_mstack; static size_t q_msp, q_mcap;
static int q_cmp(const void* a, const void* b){ char* x = ((const QObj*)a)->p; char* y = ((const QObj*)b)->p; return x < y ? -1 : x > y; }
static QObj* q_find(uintptr_t w){
  size_t lo = 0, hi = q_nobj;
  while (lo < hi) { size_t mid = (lo + hi) / 2; if ((uintptr_t)q_objs[mid].p <= w) lo = mid + 1; else hi = mid; }
  if (!lo) return 0;
  QObj* o = &q_objs[lo - 1];
  return (w - (uintptr_t)o->p < o->n) ? o : 0;
}
static void q_markword(uintptr_t w){
  QObj* o = q_find(w); if (!o || o->mark) return; o->mark = 1;
  if (o->atomic) return;
  if (q_msp == q_mcap) { q_mcap = q_mcap ? q_mcap * 2 : 4096; q_mstack = (QObj**)realloc(q_mstack, q_mcap * sizeof(QObj*)); if (!q_mstack) q_fatal("out of memory"); }
  q_mstack[q_msp++] = o;
}
/* The collector's stack scan is deliberately conservative: it reads every word
   between two stack addresses, including words that belong to no live object.
   AddressSanitizer treats those reads as redzone violations, so the scan is
   excluded from instrumentation instead of being made slower and narrower. */
#if defined(__GNUC__)
#define Q_NO_ASAN __attribute__((no_sanitize_address))
#else
#define Q_NO_ASAN
#endif
Q_NO_ASAN static void q_markrange(void* lo, void* hi){
  uintptr_t a = ((uintptr_t)lo + 7) & ~(uintptr_t)7;
  for (; a + 8 <= (uintptr_t)hi; a += 8) q_markword(*(uintptr_t*)a);
}
static void q_drain(void){ while (q_msp) { QObj* o = q_mstack[--q_msp]; q_markrange(o->p, o->p + o->n); } }
Q_NO_ASAN __attribute__((noinline)) static void q_scan_stack(void){
  /* Scan this thread's stack from the current frame up to the frame the program
     started in, and no further: the old upper bound ran 64 bytes past the top of
     the stack, which is memory the collector does not own (ASan reports it as a
     stack-buffer-overflow on any run that triggers a collection). */
  volatile char m = 0; (void)m;
  void* lo = (void*)&m; void* hi = (void*)q_stack_base;
  if (hi > lo) q_markrange(lo, hi);
  q_drain();
}
__attribute__((noinline)) static void q_gc_collect(void){
  jmp_buf jb; setjmp(jb);
  qsort(q_objs, q_nobj, sizeof(QObj), q_cmp);
  q_scan_stack();
  for (int i = 0; i < q_nroots; i++) { q_markrange(q_roots[i].p, (char*)q_roots[i].p + q_roots[i].n); q_drain(); }
  size_t j = 0, live = 0;
  for (size_t i = 0; i < q_nobj; i++) {
    if (q_objs[i].mark) { q_objs[i].mark = 0; live += q_objs[i].n; q_objs[j++] = q_objs[i]; } else free(q_objs[i].p);
  }
  q_nobj = j; q_live = live; q_since = 0; q_ncollect++;
  q_thresh = live > (32u << 20) ? live : (32u << 20);
  (void)jb;
}
static void* q_gcalloc(size_t n, int atomic){
  if (n == 0) n = 1;
  if (q_since >= q_thresh && q_stack_base) q_gc_collect();
  /* atomic only says "no pointers in here", it never means "leave it uninitialised":
     map slot tables and value arrays rely on zeroed memory for their empty state. */
  void* p = calloc(1, n);
  if (!p) { q_gc_collect(); p = calloc(1, n); if (!p) q_fatal("out of memory"); }
  if (q_nobj == q_capobj) { q_capobj = q_capobj ? q_capobj * 2 : 65536; q_objs = (QObj*)realloc(q_objs, q_capobj * sizeof(QObj)); if (!q_objs) q_fatal("out of memory"); }
  q_objs[q_nobj].p = (char*)p; q_objs[q_nobj].n = n; q_objs[q_nobj].mark = 0; q_objs[q_nobj].atomic = (unsigned char)atomic; q_nobj++;
  q_since += n;
  return p;
}
#endif
#define q_alloc(n) q_gcalloc((n), 0)
#define q_sa(n) ((char*)q_gcalloc((n), 1))
#ifdef _WIN32
#include <windows.h>
#include <psapi.h>
/* Windows: working set of this process, in KB. */
static int64_t q_rss_kb(void){ PROCESS_MEMORY_COUNTERS pmc; if (GetProcessMemoryInfo(GetCurrentProcess(), &pmc, sizeof pmc)) return (int64_t)(pmc.WorkingSetSize / 1024); return 0; }
#else
static int64_t q_rss_kb(void){ FILE* f = fopen("/proc/self/statm", "r"); long a = 0, r = 0; if (f) { if (fscanf(f, "%ld %ld", &a, &r) != 2) r = 0; fclose(f); } return (int64_t)r * 4; }
#endif
static void q_oob(int64_t i, int64_t n){ char b[96]; snprintf(b, sizeof b, "index %lld out of range (length %lld)", (long long)i, (long long)n); q_fatal(b); }
#ifdef QUNSAFE
static inline int64_t q_div(int64_t a, int64_t b){ return a / b; }
static inline int64_t q_mod(int64_t a, int64_t b){ return a % b; }
#else
static inline int64_t q_div(int64_t a, int64_t b){ if (b == 0) q_fatal("division by zero"); return a / b; }
static inline int64_t q_mod(int64_t a, int64_t b){ if (b == 0) q_fatal("division by zero"); return a % b; }
#endif
static inline Str q_cat(Str a, Str b){ char* p = q_sa(a.n + b.n + 1); memcpy(p, a.p, a.n); memcpy(p + a.n, b.p, b.n); p[a.n+b.n]=0; return (Str){p, a.n + b.n}; }
static inline bool q_streq(Str a, Str b){ return a.n == b.n && memcmp(a.p, b.p, a.n) == 0; }
static inline int q_strcmp(Str a, Str b){ int64_t m = a.n < b.n ? a.n : b.n; int c = memcmp(a.p, b.p, m); if (c) return c; return a.n < b.n ? -1 : a.n > b.n; }
static Str q_str_i(int64_t v){ char b[32]; int n = snprintf(b, 32, "%lld", (long long)v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static Str q_str_f(double v){ char b[400]; int n = snprintf(b, 400, "%.6f", v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static Str q_fmt(double v, int64_t d){ char b[400]; if (d < 0) d = 0; if (d > 40) d = 40; int n = snprintf(b, 400, "%.*f", (int)d, v); char* p = q_sa(n + 1); memcpy(p, b, n + 1); return (Str){p, n}; }
static inline Str q_str_b(bool v){ return v ? (Str){"true",4} : (Str){"false",5}; }
static int64_t q_cp_len(Str s){ int64_t n = 0; for (int64_t i = 0; i < s.n; i++) if (((unsigned char)s.p[i] & 0xC0) != 0x80) n++; return n; }
// a code-point index to a byte offset: every byte that is not a UTF-8
// continuation byte starts one code point
static int64_t q_cp_off(Str s, int64_t cp){ int64_t seen = 0, i = 0; while (i < s.n && seen < cp) { i++; if (((unsigned char)s.p[i] & 0xC0) != 0x80) seen++; } return i; }
static Str q_substr(Str s, int64_t a, int64_t b){ if (a < 0) a = 0; if (b < a) b = a; int64_t pa = q_cp_off(s, a), pb = q_cp_off(s, b); return (Str){s.p + pa, pb - pa}; }
static int64_t q_parse_i(Str s){ char b[64]; int64_t n = s.n < 63 ? s.n : 63; memcpy(b, s.p, n); b[n]=0; return strtoll(b, 0, 10); }
static double q_parse_f(Str s){ char b[64]; int64_t n = s.n < 63 ? s.n : 63; memcpy(b, s.p, n); b[n]=0; return strtod(b, 0); }
static inline void q_ps(Str s){ fwrite(s.p, 1, s.n, stdout); }
static inline void q_sp(void){ putchar(' '); }
static inline void q_nl(void){ putchar('\\n'); }
#ifdef _WIN32
/* Windows: seconds since the machine booted, from the high-resolution counter. */
static double q_clock(void){ LARGE_INTEGER f, c; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&c); return (double)c.QuadPart / (double)f.QuadPart; }
#else
static double q_clock(void){ struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }
#endif
static inline int64_t q_mini(int64_t a, int64_t b){ return a < b ? a : b; }
static inline int64_t q_maxi(int64_t a, int64_t b){ return a > b ? a : b; }
static inline double q_minf(double a, double b){ return a < b ? a : b; }
static inline double q_maxf(double a, double b){ return a > b ? a : b; }
static inline int64_t q_absi(int64_t a){ return a < 0 ? -a : a; }
`;

// The native canvas: implemented in runtime/windows/gui.c, which a gui build links.
const GUI_DECLS = `
/* native canvas (runtime/windows/gui.c) */
void q_canvas(int64_t w, int64_t h);
void q_clear(void);
void q_fill(Str s);
Str q_rgb(int64_t r, int64_t g, int64_t b);
Str q_text_input(void);
void q_text_clear(void);
void q_text_set(Str s);
void q_rect(double x, double y, double w, double h);
void q_rect_outline(double x, double y, double w, double h, double t);
void q_circle(double x, double y, double r);
void q_line(double x1, double y1, double x2, double y2);
void q_text(Str s, double x, double y);
int q_key(Str s);
int q_key_pressed(Str s);
int64_t q_text_width(Str s);
int64_t q_text_height(Str s);
void q_text_size(double px);
double q_mouse_x(void);
double q_mouse_y(void);
void q_frame(void (*update)(double));
int64_t q_mouse_down(int64_t button);
int64_t q_mouse_clicked(int64_t button);
int64_t q_hit_rect(double px, double py, double x, double y, double w, double h);
int64_t q_mouse_in(double x, double y, double w, double h);
int64_t q_clicked_in(double x, double y, double w, double h);
void q_window_title(Str s);
void q_fullscreen(int64_t on);
void q_vsync(int64_t on);
void q_image(Str path, double x, double y, double w, double h);
int64_t q_image_load(Str path);
int64_t q_image_width(int64_t idx);
int64_t q_image_height(int64_t idx);
void q_image_draw(int64_t idx, double x, double y);
void q_image_draw_scaled(int64_t idx, double x, double y, double w, double h, int64_t flip_x, int64_t flip_y);
void q_image_draw_part(int64_t idx, double sx, double sy, double sw, double sh, double x, double y, double w, double h, int64_t flip_x, int64_t flip_y);
void q_image_draw_rot(int64_t idx, double cx, double cy, double w, double h, double deg, int64_t flip_x, int64_t flip_y);
int64_t q_sound_load(Str path);
void q_sound_play(int64_t idx, double volume);
void q_sound_loop(int64_t idx, double volume);
void q_sound_stop(int64_t idx);
void q_sound_stop_all(void);
int64_t q_sound_playing(int64_t idx);
void q_sound_volume(int64_t idx, double volume);
void q_image_tint(int64_t r, int64_t g, int64_t b, double a);
`;

// Files, for a game's settings and its high score. Emitted for every C build;
// the strings come from the same allocator as every other string.
// Assets embedded in the .exe: `avelrik build --embed a.png,b.wav` turns each file
// into a byte table in the program's own C, and q_emb_find() is the name lookup
// the image and sound loaders try before they touch the disk. Emitted for every
// C build, empty when nothing is embedded, so the runtime always links.
function embedC(list) {
  const cstr = t => '"' + String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  let o = '\n/* ---- assets embedded by avelrik build --embed ---- */\n';
  o += 'typedef struct QEmb { const char *name; const char *base; const unsigned char *data; unsigned long len; } QEmb;\n';
  if (!list || !list.length) {
    o += 'const QEmb *q_emb_find(const char *name) { (void)name; return 0; }\n';
    return o;
  }
  list.forEach((a, i) => {
    o += `static const unsigned char q_emb_${i}[] = {\n`;
    for (let j = 0; j < a.data.length; j += 24) o += '  ' + Array.from(a.data.slice(j, j + 24)).join(',') + ',\n';
    o += '};\n';
  });
  o += 'static const QEmb q_emb_tab[] = {\n';
  list.forEach((a, i) => { o += `  { ${cstr(a.name)}, ${cstr(a.base)}, q_emb_${i}, ${a.data.length} },\n`; });
  o += '};\n';
  o += 'const QEmb *q_emb_find(const char *name) {\n';
  o += '  const char *base = strrchr(name, \'/\');\n  base = base ? base + 1 : name;\n';
  o += '  for (unsigned long i = 0; i < sizeof q_emb_tab / sizeof q_emb_tab[0]; i++)\n';
  o += '    if (!strcmp(q_emb_tab[i].name, name) || !strcmp(q_emb_tab[i].base, base)) return &q_emb_tab[i];\n';
  o += '  return 0;\n}\n';
  return o;
}

const FS_C = `#include <sys/stat.h>
#include <sys/types.h>
#include <dirent.h>
static Str q_sdup(const char* s){ size_t n = strlen(s); char* p = q_sa(n + 1); memcpy(p, s, n + 1); return (Str){p, (int64_t)n}; }
static int64_t q_file_size(Str path){ struct stat st; if (stat(q_z(path), &st) != 0) return -1; return (int64_t)st.st_size; }
static bool q_dir_make(Str path){ struct stat st; if (stat(q_z(path), &st) == 0) return true; return mkdir(q_z(path), 0777) == 0; }
static Str q_file_read(Str path){ FILE* f = fopen(q_z(path), "rb"); if (!f) return (Str){"", 0}; fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET); if (n < 0) n = 0; char* b = q_sa((size_t)n + 1); size_t got = n > 0 ? fread(b, 1, (size_t)n, f) : 0; fclose(f); b[got] = 0; return (Str){b, (int64_t)got}; }
static bool q_file_write(Str path, Str text){ FILE* f = fopen(q_z(path), "wb"); if (!f) return false; size_t w = text.n > 0 ? fwrite(text.p, 1, (size_t)text.n, f) : 0; fclose(f); return w == (size_t)text.n; }
static bool q_file_append(Str path, Str text){ FILE* f = fopen(q_z(path), "ab"); if (!f) return false; size_t w = text.n > 0 ? fwrite(text.p, 1, (size_t)text.n, f) : 0; fclose(f); return w == (size_t)text.n; }
static bool q_file_exists(Str path){ FILE* f = fopen(q_z(path), "rb"); if (f) { fclose(f); return true; } return false; }
static bool q_file_delete(Str path){ return remove(q_z(path)) == 0; }
`;

const MEDIA_C = `#include <stdarg.h>
static Str q_q(Str s){ char* p = q_sa(s.n * 4 + 3); int64_t k = 0; p[k++] = '\\''; for (int64_t i = 0; i < s.n; i++) { if (s.p[i] == '\\'') { memcpy(p + k, "'\\\\''", 4); k += 4; } else p[k++] = s.p[i]; } p[k++] = '\\''; p[k] = 0; return (Str){p, k}; }
static const char* q_z(Str s){ char* p = q_sa(s.n + 1); memcpy(p, s.p, s.n); p[s.n] = 0; return p; }
static int q_sys(const char* fmt, ...){ char b[8192]; va_list ap; va_start(ap, fmt); vsnprintf(b, sizeof b, fmt, ap); va_end(ap); fflush(stdout); int r = system(b); return r; }
#define FF "ffmpeg -y -loglevel error "
static int64_t q_m_ffmpeg(Str a){ return q_sys(FF "%s", q_z(a)); }
static bool q_m_image_resize(Str i, Str o, int64_t w, int64_t h){ return !q_sys(FF "-i %s -vf scale=%lld:%lld %s", q_q(i).p, (long long)w, (long long)h, q_q(o).p); }
static bool q_m_image_gray(Str i, Str o){ return !q_sys(FF "-i %s -vf hue=s=0 %s", q_q(i).p, q_q(o).p); }
static bool q_m_image_blur(Str i, Str o, int64_t r){ return !q_sys(FF "-i %s -vf boxblur=%lld %s", q_q(i).p, (long long)r, q_q(o).p); }
static bool q_m_video_trim(Str i, Str o, double a, double b){ return !q_sys(FF "-i %s -ss %.3f -to %.3f %s", q_q(i).p, a, b, q_q(o).p); }
static bool q_m_video_speed(Str i, Str o, double f){ return !q_sys(FF "-i %s -filter:v setpts=PTS/%.3f -an %s", q_q(i).p, f, q_q(o).p); }
static bool q_m_video_gif(Str i, Str o){ return !q_sys(FF "-i %s -vf fps=12,scale=480:-1:flags=lanczos %s", q_q(i).p, q_q(o).p); }
static bool q_m_video_audio(Str i, Str o){ return !q_sys(FF "-i %s -vn %s", q_q(i).p, q_q(o).p); }
static bool q_m_video_frame(Str i, Str o, double t){ return !q_sys(FF "-ss %.3f -i %s -frames:v 1 %s", t, q_q(i).p, q_q(o).p); }
static bool q_m_video_title(Str i, Str o, Str t, double s){ char* c = q_sa(t.n + 1); int64_t k = 0; for (int64_t j = 0; j < t.n; j++) { unsigned char ch = t.p[j]; if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch == ' ' || ch == '.' || ch == '-') c[k++] = ch; } c[k] = 0;
  return !q_sys(FF "-i %s -vf \\"drawtext=text='%s':fontsize=h/12:fontcolor=white:box=1:boxcolor=black@0.5:x=(w-text_w)/2:y=(h-text_h)/2:enable='between(t,0,%.3f)'\\" %s", q_q(i).p, c, s, q_q(o).p); }
static bool q_m_video_join(Str a, Str b, Str o){ return !q_sys(FF "-i %s -i %s -filter_complex \\"[0:v][1:v]concat=n=2:v=1:a=0[v]\\" -map \\"[v]\\" -pix_fmt yuv420p %s", q_q(a).p, q_q(b).p, q_q(o).p); }
static bool q_m_video_testsrc(Str o, double d, int64_t w, int64_t h){ return !q_sys(FF "-f lavfi -i testsrc=duration=%.3f:size=%lldx%lld:rate=30 -pix_fmt yuv420p %s", d, (long long)w, (long long)h, q_q(o).p); }
static bool q_m_video_from_frames(Str pat, Str o, int64_t fps){ return !q_sys(FF "-framerate %lld -i %s -pix_fmt yuv420p %s", (long long)fps, q_q(pat).p, q_q(o).p); }
static bool q_m_ai_image(Str prompt, Str o){ char* e = q_sa(prompt.n * 3 + 1); int64_t k = 0; for (int64_t j = 0; j < prompt.n; j++) { unsigned char ch = prompt.p[j]; if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) e[k++] = ch; else k += sprintf(e + k, "%%%02X", ch); } e[k] = 0;
  return !q_sys("curl -sfL --max-time 120 -o %s \\"https://image.pollinations.ai/prompt/%s\\"", q_q(o).p, e); }
`;

// does the program call this built-in anywhere? the answer decides whether a
// runtime function that needs a type only this call uses gets emitted at all
function usesCall(prog, name) {
  let hit = false;
  const walk = x => {
    if (hit || !x || typeof x !== 'object') return;
    if (Array.isArray(x)) { for (const y of x) walk(y); return; }
    if (x.k === 'call' && x.name === name) { hit = true; return; }
    for (const k of Object.keys(x)) if (k !== 'k') walk(x[k]);
  };
  walk(prog);
  return hit;
}

function emitC(prog, info, opts = {}) {
  const { structs, enums, fns, types } = info;
  const closures = info.closures || [];
  let curCtx = null, curCl = null;
  const implFns = [];
  if (info.impls) for (const m of info.impls.values()) for (const d of m.values()) implFns.push(d);
  const traits = info.traits || new Map(), impls = info.impls || new Map();
  const isTrait = t => traits.has(t);
  const vtName = (tr, st) => `q_${tr}_${st}_vt`;
  // a struct value going into a trait slot becomes { data pointer, method table }
  const box = (e, want) => `((${want}_box){ (void*)(${ex(e)}), ${vtName(want, e.t)} })`;
  const adapt = (e, want) => (want && isTrait(want) && e.t !== want) ? box(e, want) : ex(e);
  const ct = t => (traits.has(t) ? t + '_box' : ct0(t));
  let curRet = null;
  const EN = enums || new Map();
  let tmp = 0;
  const out = [];
  const L = s => out.push(s);
  // every module a statement can come from, in the order first seen, so a
  // statement can store a small index instead of a string
  const modFiles = [];
  const fileIdx = f => { if (!f) return -1; let i = modFiles.indexOf(f); if (i < 0) { modFiles.push(f); i = modFiles.length - 1; } return i; };
  let curFl = -1;
  for (const d of fns.values()) fileIdx(d._file);
  for (const d of implFns) fileIdx(d._file);
  for (const c of closures) fileIdx(c._file);
  out.push((opts.unsafe ? '#define QUNSAFE 1\n' : '') + (opts.nogc ? '#define QNOGC 1\n' : '') + PRELUDE + MEDIA_C + FS_C + DL_C.TEXT + AI_C + embedC(opts.embed) + (opts.gui ? GUI_DECLS : ''));

  // forward declarations
  for (const d of structs.values()) L(`typedef struct ${tn(d.name)} ${tn(d.name)};`);
  for (const d of EN.values()) L(`typedef struct ${tn(d.name)} ${tn(d.name)};`);
  const arrTypes = [...types];
  // include element types nested inside
  const all = new Set(); const add = t => { if (isArr(t)) { add(elOf(t)); all.add(t); } };
  arrTypes.forEach(add);
  // an enum variant can carry a map or an array that the program never names
  // anywhere else, and the checker registers payload types through its own
  // path, so a variant field is walked here before the lists are taken: without
  // this the enum struct names M_str_S_v_Json and no such type is ever emitted
  for (const d of EN.values()) for (const v of d.variants) for (const f of v.fields) {
    if (isMap(f.t)) types.add(f.t);
    if (isArr(f.t)) types.add(f.t);
  }
  const mapList = [...types].filter(isMap);
  // map_keys() hands back an array of the key type, so that array type always
  // needs emitting even when the program never builds one itself
  for (const t of mapList) add('[' + mapKV(t)[0] + ']');
  const arrList = [...all];
  for (const t of arrList) L(`typedef struct ${tn(t)} ${tn(t)};`);
  // a map type can be named by an enum variant, and the variants are written
  // before the map structs are defined further down, so the map needs its
  // forward typedef here with the arrays. Without it the variant field names a
  // type the compiler has never seen and gcc refuses the file.
  for (const t of mapList) L(`typedef struct ${tn(t)} ${tn(t)};`);
  // function values: one typedef per signature, shallow signatures first so a
  // signature that takes a function value still has its own typedef by then
  const fnList = [...types].filter(isFn).sort((a, b) => a.length - b.length);
  for (const t of fnList) L(`typedef struct { void* code; void* env; } ${fnName(t)};`);
  for (const d of structs.values()) {
    L(`struct ${tn(d.name)} {`);
    for (const f of d.fields) L(`  ${ct(f.t)} ${mangle(f.n)};`);
    if (!d.fields.length) L('  char _empty;');
    L('};');
  }
  for (const d of EN.values()) {
    const a = tn(d.name);
    L(`struct ${a} { int32_t tag; union {`);
    d.variants.forEach((v, i) => {
      if (!v.fields.length) L(`  struct { char _e; } v${i};`);
      else L(`  struct { ${v.fields.map(f => `${ct(f.t)} f_${mangle(f.n)};`).join(' ')} } v${i};`);
    });
    L('} u; };');
  }
  for (const t of arrList) {
    const a = tn(t), T = ct(elOf(t));
    L(`struct ${a} { ${T}* d; int64_t n, cap; };`);
    L(`static ${a}* ${a}_new(void){ ${a}* a = (${a}*)q_alloc(sizeof(${a})); a->d = 0; a->n = 0; a->cap = 0; return a; }`);
    L(`static void ${a}_push(${a}* a, ${T} v){ if (a->n == a->cap) { int64_t nc = a->cap ? a->cap * 2 : 8; ${T}* nd = (${T}*)q_gcalloc(nc * sizeof(${T}), ${['int','float','bool'].includes(elOf(t)) ? 1 : 0}); if (a->n) memcpy(nd, a->d, a->n * sizeof(${T})); a->d = nd; a->cap = nc; } a->d[a->n++] = v; }`);
    L(`static ${T} ${a}_pop(${a}* a){ if (!a->n) q_fatal("pop from empty array"); ${T} r = a->d[--a->n]; memset(&a->d[a->n], 0, sizeof(${T})); return r; }`);
    L(`#ifdef QUNSAFE\nstatic inline ${T}* ${a}_at(${a}* a, int64_t i){ return &a->d[i]; }\n#else\nstatic inline ${T}* ${a}_at(${a}* a, int64_t i){ if ((uint64_t)i >= (uint64_t)a->n) q_oob(i, a->n); return &a->d[i]; }\n#endif`);
  }
  if (usesCall(prog, 'dir_list')) {
    L(`static A_str* q_dir_list(Str path){ A_str* a = A_str_new(); DIR* d = opendir(q_z(path)); if (!d) return a; struct dirent* e; while ((e = readdir(d))) { if (e->d_name[0] == '.' && (e->d_name[1] == 0 || (e->d_name[1] == '.' && e->d_name[2] == 0))) continue; A_str_push(a, q_sdup(e->d_name)); } closedir(d); return a; }`);
  }
  for (const t of mapList) {
    const a = tn(t), [k, v] = mapKV(t);
    const K = ct0(k), V = ct0(v);
    const kAtomic = k === 'str' ? 0 : 1;
    const vAtomic = ['int', 'float', 'bool'].includes(v) ? 1 : 0;
    const hash = k === 'str'
      ? `static uint64_t ${a}_hash(${K} s){ uint64_t h = 1469598103934665603ULL; for (int64_t i = 0; i < s.n; i++) { h ^= (unsigned char)s.p[i]; h *= 1099511628211ULL; } return h; }`
      : `static uint64_t ${a}_hash(${K} x){ uint64_t h = (uint64_t)x; h ^= h >> 33; h *= 0xff51afd7ed558ccdULL; h ^= h >> 33; return h; }`;
    const eq = k === 'str'
      ? `static int ${a}_eq(${K} x, ${K} y){ return x.n == y.n && (x.n == 0 || memcmp(x.p, y.p, (size_t)x.n) == 0); }`
      : `static int ${a}_eq(${K} x, ${K} y){ return x == y; }`;
    L(`typedef struct ${a} ${a};`);
    L(`struct ${a} { int64_t n, cap; ${K}* k; unsigned char* used; ${V}* v; };`);
    L(hash);
    L(eq);
    L(`static ${a}* ${a}_new(void){ ${a}* m = (${a}*)q_alloc(sizeof(${a})); memset(m, 0, sizeof *m); return m; }`);
    L(`static void ${a}_put(${a}* m, ${K} key, ${V} val);`);
    L(`static void ${a}_grow(${a}* m){ int64_t oc = m->cap; ${K}* ok = m->k; unsigned char* ou = m->used; ${V}* ov = m->v; m->cap = oc ? oc * 2 : 16; m->n = 0; m->k = (${K}*)q_gcalloc(m->cap * sizeof(${K}), ${kAtomic}); m->used = (unsigned char*)q_gcalloc(m->cap, 1); m->v = (${V}*)q_gcalloc(m->cap * sizeof(${V}), ${vAtomic}); for (int64_t i = 0; i < oc; i++) if (ou[i] == 1) ${a}_put(m, ok[i], ov[i]); }`);
    L(`static void ${a}_put(${a}* m, ${K} key, ${V} val){ uint64_t mask = (uint64_t)(m->cap - 1), i = ${a}_hash(key) & mask; while (m->used[i] == 1) { if (${a}_eq(m->k[i], key)) { m->v[i] = val; return; } i = (i + 1) & mask; } m->used[i] = 1; m->k[i] = key; m->v[i] = val; m->n++; }`);
    L(`static void ${a}_set(${a}* m, ${K} key, ${V} val){ if ((m->n + 1) * 10 >= m->cap * 7) ${a}_grow(m); ${a}_put(m, key, val); }`);
    L(`static int64_t ${a}_find(${a}* m, ${K} key){ if (!m->cap) return -1; uint64_t mask = (uint64_t)(m->cap - 1), i = ${a}_hash(key) & mask; while (m->used[i]) { if (m->used[i] == 1 && ${a}_eq(m->k[i], key)) return (int64_t)i; i = (i + 1) & mask; } return -1; }`);
    L(`static ${V} ${a}_get(${a}* m, ${K} key){ ${V} z; memset(&z, 0, sizeof z); int64_t i = ${a}_find(m, key); return i < 0 ? z : m->v[i]; }`);
    L(`static bool ${a}_has(${a}* m, ${K} key){ return ${a}_find(m, key) >= 0; }`);
    L(`static void ${a}_del(${a}* m, ${K} key){ int64_t i = ${a}_find(m, key); if (i < 0) return; m->used[i] = 2; m->n--; memset(&m->k[i], 0, sizeof(${K})); memset(&m->v[i], 0, sizeof(${V})); }`);
    L(`static ${tn('[' + k + ']')}* ${a}_keys(${a}* m){ ${tn('[' + k + ']')}* a = ${tn('[' + k + ']')}_new(); for (int64_t i = 0; i < m->cap; i++) if (m->used[i] == 1) ${tn('[' + k + ']')}_push(a, m->k[i]); return a; }`);
  }
  if (arrList.includes('[int]')) L(IMG_C + DL_C.BYTES);
  // prototypes
  for (const [tn] of traits) L(`typedef struct { void* d; const void** vt; } ${tn}_box;`);
  for (const d of implFns) L(`static ${ct(d.ret)} ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ')});`);
  for (const d of fns.values()) L(`static ${ct(d.ret)} ${mangle(d.name)}(${d.params.length ? d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ') : 'void'});`);
  // every function value is called as code(env, args), so a plain function needs
  // a thunk that ignores the environment slot
  for (const d of fns.values()) {
    const ps = d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ');
    const call = `${mangle(d.name)}(${d.params.map(p => mangle(p.n)).join(', ')})`;
    L(`static ${ct(d.ret)} ${mangle(d.name)}__thunk(void* q_env${ps ? ', ' + ps : ''}) { (void)q_env; ${d.ret === 'void' ? call : 'return ' + call}; }`);
  }
  // closures: an environment struct holding one slot per capture, a make
  // function that fills it, and the body itself taking the environment first
  for (const c of closures) {
    c.ft = 'fn(' + c.params.map(p => p.t).join(',') + ')->' + c.ret;
    c.captureMap = new Map(c.captures.map(x => [x.n, x]));
    L(`typedef struct { ${c.captures.length ? c.captures.map(x => `${ct0(x.t)} ${x.mut ? '*' : ''}${mangle(x.n)};`).join(' ') : 'char _empty;'} } env_${c.name};`);
  }
  for (const c of closures) {
    L(`static ${ct0(c.ret)} ${mangle(c.name)}(void* q_env${c.params.map(p => ', ' + ct(p.t) + ' ' + mangle(p.n)).join('')});`);
    L(`static ${fnName(c.ft)} ${mangle(c.name)}_make(${c.captures.map(x => `${ct0(x.t)}${x.mut ? '*' : ''} ${mangle('cap_' + x.n)}`).join(', ') || 'void'}) {`);
    L(`  env_${c.name}* q_e = (env_${c.name}*)q_alloc(sizeof(env_${c.name}));`);
    for (const x of c.captures) L(`  q_e->${mangle(x.n)} = ${mangle('cap_' + x.n)};`);
    L(`  return (${fnName(c.ft)}){ (void*)${mangle(c.name)}, (void*)q_e };`);
    L('}');
  }
  for (const [tn, tr] of traits) {
    for (const [sn, ms] of impls) {
      if (!tr.methods.every(m => ms.has(m.n))) continue;
      L(`static const void* ${vtName(tn, sn)}[] = { ${tr.methods.map(m => `(void*)${mangle(sn + '_' + m.n)}`).join(', ')} };`);
    }
  }
  for (const [n, v] of info.globals) L(`static ${ct(v.t)} ${mangle(n)};`);

  // expressions
  const num = e => e.t === 'float' ? (Number.isInteger(e.v) ? e.v + '.0' : String(e.v)) : (e.v > 9007199254740991 ? `${e.v}ULL` : `${e.v}LL`);
  function ex(e) {
    switch (e.k) {
      case 'num': return num(e);
      case 'bool': return e.v ? 'true' : 'false';
      case 'strlit': return cstr(e.v);
      case 'id': {
        if (curCl && curCl.captureMap && curCl.captureMap.has(e.name)) {
          const c = curCl.captureMap.get(e.name);
          return c.mut ? `(*q_e->${mangle(e.name)})` : `q_e->${mangle(e.name)}`;
        }
        if (curCtx && curCtx.boxed && curCtx.boxed.has(e.name)) return `(*${mangle(e.name)})`;
        if (e.fnref) return `(${tn(e.t)}){ (void*)${mangle(e.name)}__thunk, 0 }`;
        return mangle(e.name);
      }
      case 'un': return e.op === '-' ? `(-${ex(e.e)})` : `(!${ex(e.e)})`;
      case 'bin': {
        const l = ex(e.l), r = ex(e.r), lt = e.l.t, op = e.op;
        if (lt === 'str' && e.r.t === 'str') {
          if (op === '+') return `q_cat(${l}, ${r})`;
          if (op === '==') return `q_streq(${l}, ${r})`;
          if (op === '!=') return `(!q_streq(${l}, ${r}))`;
          return `(q_strcmp(${l}, ${r}) ${op} 0)`;
        }
        if (e.t === 'int' && op === '/') return `q_div(${l}, ${r})`;
        if (op === '%') return `q_mod(${l}, ${r})`;
        return `(${l} ${op} ${r})`;
      }
      case 'arr': {
        const a = tn(e.t), id = '_a' + (tmp++);
        return `({ ${a}* ${id} = ${a}_new(); ${e.items.map(i => `${a}_push(${id}, ${ex(i)});`).join(' ')} ${id}; })`;
      }
      case 'slit': {
        const s = tn(e.name), id = '_s' + (tmp++);
        return `({ ${s}* ${id} = (${s}*)q_alloc(sizeof(${s})); ${e.fields.map(f => `${id}->${mangle(f.n)} = ${ex(f.e)};`).join(' ')} ${id}; })`;
      }
      case 'fld': return `(${ex(e.e)})->${mangle(e.name)}`;
      case 'idx': return `(*${tn(e.e.t)}_at(${ex(e.e)}, ${ex(e.i)}))`;
      case 'ctor': case 'evariant': {
        const a = tn(e.en), id = '_e' + (tmp++);
        const set = (e.args || []).map((x, i) => `${id}->u.v${e.vi}.f_${mangle(e.enum.variants[e.vi].fields[i].n)} = ${ex(x)};`).join(' ');
        return `({ ${a}* ${id} = (${a}*)q_alloc(sizeof(${a})); ${id}->tag = ${e.vi}; ${set} ${id}; })`;
      }
      case 'mcall': {
        if (e.dispatch === 'static') return `${mangle(e.implFn.selfType + '_' + e.name)}(${[e.e, ...e.args].map(ex).join(', ')})`;
        const tr = traits.get(e.traitName);
        const idx = tr.methods.findIndex(m => m.n === e.name);
        const sig = tr.methods[idx];
        const sigT = `${ct(sig.ret)} (*)(void*${sig.params.map(p => ', ' + ct(p.t)).join('')})`;
        const id = '_b' + (tmp++);
        return `({ ${e.traitName}_box ${id} = ${ex(e.e)}; ((${sigT})${id}.vt[${idx}])(${id}.d${e.args.map(a => ', ' + ex(a)).join('')}); })`;
      }
      case 'await': throw new QError('async functions need the JS backend: build with --target js');
      case 'shiftl': return `(int64_t)((uint64_t)(${ex(e.e)}) << ${e.n})`;
      case 'closure': {
        const c = closures.find(x => x.body === e.body);
        // a captured var is already a cell pointer in the enclosing function, a
        // captured let is a plain value: both are just the name here. A captured
        // var that is a top-level global is a plain value too, so its address is
        // what the closure needs.
        const args = c.captures.map(x => (x.mut && info.globals && info.globals.has(x.n)) ? '&' + mangle(x.n) : mangle(x.n));
        return `${mangle(c.name)}_make(${args.join(', ')})`;
      }
      case 'call': return call(e);
    }
    throw new Error('emit ' + e.k);
  }
  function call(e) {
    const A = e.args, n = e.name;
    if (e.thru) {
      const sig = e.sig;
      return `((${ct0(sig.ret)} (*)(void*${sig.params.map(p => ', ' + ct0(p)).join('')}))${mangle(n)}.code)(${mangle(n)}.env${A.length ? ', ' + A.map(ex).join(', ') : ''})`;
    }
    if (e.media) return `q_m_${n}(${A.map(ex).join(', ')})`;
    if (e.dl) return `q_dl_${n.slice(9)}(${A.map(ex).join(', ')})`;
    if (e.user) return `${mangle(n)}(${A.map(ex).join(', ')})`;
    if (e.web) {
      if (n === 'dir_list') return `q_dir_list(${ex(A[0])})`;
      if (n === 'dir_make') return `q_dir_make(${ex(A[0])})`;
      if (n === 'file_size') return `q_file_size(${ex(A[0])})`;
      if (n === 'frame') return `q_frame(${mangle(A[0].name)})`;
      return `q_${n}(${A.map(ex).join(', ')})`;
    }
    switch (n) {
      case 'print': {
        const parts = [];
        A.forEach((a, i) => { if (i) parts.push('q_sp()'); parts.push(`q_ps(${toStr(a)})`); });
        parts.push('q_nl()'); return `(${parts.join(', ')})`;
      }
      case 'len': return A[0].t === 'str' ? `q_cp_len(${ex(A[0])})` : `(${ex(A[0])})->n`;
      case 'ask': return `q_ai_ask(${ex(A[0])})`;
      case 'ask_int': return `q_ai_int(${ex(A[0])})`;
      case 'ask_float': return `q_ai_float(${ex(A[0])})`;
      case 'ask_bool': return `q_ai_bool(${ex(A[0])})`;
      case 'map_new': return `${tn(e.t)}_new()`;
      case 'map_set': return `${tn(A[0].t)}_set(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'map_get': return `${tn(A[0].t)}_get(${ex(A[0])}, ${ex(A[1])})`;
      case 'map_has': return `${tn(A[0].t)}_has(${ex(A[0])}, ${ex(A[1])})`;
      case 'map_del': return `${tn(A[0].t)}_del(${ex(A[0])}, ${ex(A[1])})`;
      case 'map_keys': return `${tn(A[0].t)}_keys(${ex(A[0])})`;
      case 'push': return `${tn(A[0].t)}_push(${ex(A[0])}, ${ex(A[1])})`;
      case 'pop': return `${tn(A[0].t)}_pop(${ex(A[0])})`;
      case 'str': return toStr(A[0]);
      case 'int': return A[0].t === 'str' ? `q_parse_i(${ex(A[0])})` : `((int64_t)(${ex(A[0])}))`;
      case 'float': return A[0].t === 'str' ? `q_parse_f(${ex(A[0])})` : `((double)(${ex(A[0])}))`;
      case 'band': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} & (uint32_t)${ex(A[1])}))`;
      case 'bor': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} | (uint32_t)${ex(A[1])}))`;
      case 'bxor': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} ^ (uint32_t)${ex(A[1])}))`;
      case 'shl': return `((int64_t)(uint32_t)((uint32_t)${ex(A[0])} << ((uint32_t)${ex(A[1])} & 31u)))`;
      case 'shr': return `((int64_t)((uint32_t)${ex(A[0])} >> ((uint32_t)${ex(A[1])} & 31u)))`;
      case 'sqrt': case 'sin': case 'cos': case 'tan': case 'asin': case 'acos':
      case 'floor': case 'ceil': case 'round': case 'exp': return `${n}(${ex(A[0])})`;
      case 'log': return `log(${ex(A[0])})`;
      case 'pow': return `pow(${ex(A[0])}, ${ex(A[1])})`;
      case 'atan2': return `atan2(${ex(A[0])}, ${ex(A[1])})`;
      case 'abs': return e.t === 'int' ? `q_absi(${ex(A[0])})` : `fabs(${ex(A[0])})`;
      case 'min': case 'max': return `q_${n}${e.t === 'int' ? 'i' : 'f'}(${ex(A[0])}, ${ex(A[1])})`;
      case 'substr': return `q_substr(${ex(A[0])}, ${ex(A[1])}, ${ex(A[2])})`;
      case 'fmt': return `q_fmt(${ex(A[0])}, ${ex(A[1])})`;
      case 'clock': return 'q_clock()';
      case 'rss_kb': return 'q_rss_kb()';
      case 'random': return '(rand() / (double)RAND_MAX)';
      case 'exit': return `(fflush(stdout), exit((int)${ex(A[0])}))`;
      case 'assert': return `((${ex(A[0])}) ? (void)0 : q_fatal(${A[1] ? `(${ex(A[1])}).p` : '"assertion failed"'}))`;
    }
    throw new Error('emit call ' + n);
  }
  function toStr(a) {
    const s = ex(a);
    return a.t === 'str' ? s : a.t === 'int' ? `q_str_i(${s})` : a.t === 'float' ? `q_str_f(${s})` : `q_str_b(${s})`;
  }

  // statements
  const ind = n => '  '.repeat(n);
  function st(s, d, brk) {
    const I = ind(d);
    // the line the program is on, so a runtime error can say where it happened:
    // one store per statement, and q_oob and q_fatal read it
    if (s.line) { L(`${I}q_line = ${s.line};`); L(`${I}q_fl = ${curFl};`); }
    switch (s.k) {
      case 'let': {
        if (curCtx && curCtx.boxed && curCtx.boxed.has(s.name)) {
          L(`${I}${ct(s.t)}* ${mangle(s.name)} = (${ct(s.t)}*)q_alloc(sizeof(${ct(s.t)})); ${I}*${mangle(s.name)} = ${adapt(s.e, s.t)};`);
        } else L(`${I}${ct(s.t)} ${mangle(s.name)} = ${adapt(s.e, s.t)};`);
        break;
      }
      case 'assign': {
        const t = ex(s.target);
        if (s.tt === 'str' && s.op === '+=') L(`${I}${t} = q_cat(${t}, ${ex(s.e)});`);
        else if (s.tt === 'int' && s.op === '/=') L(`${I}${t} = q_div(${t}, ${ex(s.e)});`);
        else if (s.op === '%=') L(`${I}${t} = q_mod(${t}, ${ex(s.e)});`);
        else L(`${I}${t} ${s.op} ${ex(s.e)};`);
        break;
      }
      case 'if':
        L(`${I}if (${ex(s.c)}) {`); s.a.forEach(x => st(x, d + 1)); 
        if (s.b) { L(`${I}} else {`); s.b.forEach(x => st(x, d + 1)); }
        L(`${I}}`); break;
      case 'while': L(`${I}while (${ex(s.c)}) {`); s.body.forEach(x => st(x, d + 1)); L(`${I}}`); break;
      case 'forr': {
        const e = '_e' + (tmp++), v = mangle(s.v);
        L(`${I}for (int64_t ${v} = ${ex(s.from)}, ${e} = ${ex(s.to)}; ${v} < ${e}; ${v}++) {`);
        s.body.forEach(x => st(x, d + 1)); L(`${I}}`); break;
      }
      case 'fore': {
        const a = '_a' + (tmp++), i = '_i' + (tmp++);
        L(`${I}{ ${tn(s.e.t)}* ${a} = ${ex(s.e)};`);
        L(`${I}for (int64_t ${i} = 0; ${i} < ${a}->n; ${i}++) { ${ct(s.t)} ${mangle(s.v)} = ${a}->d[${i}];`);
        s.body.forEach(x => st(x, d + 1)); L(`${I}} }`); break;
      }
      case 'match': {
        const a = tn(s.en), m = '_m' + (tmp++);
        L(`${I}{ ${a}* ${m} = ${ex(s.e)};`);
        L(`${I}  switch (${m}->tag) {`);
        s.arms.forEach(arm => {
          L(arm.wild ? `${I}  default: {` : `${I}  case ${arm.vi}: {`);
          if (!arm.wild) arm.binds.forEach((b, i) => L(`${I}    ${ct(s.enum.variants[arm.vi].fields[i].t)} ${mangle(b)} = ${m}->u.v${arm.vi}.f_${mangle(s.enum.variants[arm.vi].fields[i].n)};`));
          arm.body.forEach(x => st(x, d + 2));
          L(`${I}  } break;`);
        });
        L(`${I}  }`);
        L(`${I}}`);
        break;
      }
      case 'ret': {
        // The depth counter must fall when the frame dies, not before the
        // expression runs. A direct call in return position is a tail call, so
        // the frame is gone before the callee starts and the counter can drop
        // first (that keeps a tail-recursive loop flat). Anything else keeps the
        // frame alive until the expression is evaluated, so the value is taken
        // first and the counter drops after it.
        if (!s.e) { L(`${I}q_depth_leave(); return;`); break; }
        const isTail = s.e.k === 'call' || s.e.k === 'mcall';
        if (isTail) { L(`${I}q_depth_leave(); return ${adapt(s.e, curRet)};`); break; }
        L(`${I}{ ${ct(curRet)} q_ret = ${adapt(s.e, curRet)}; q_depth_leave(); return q_ret; }`);
        break;
      }
      case 'break': L(`${I}break;`); break;
      case 'continue': L(`${I}continue;`); break;
      case 'expr': L(`${I}${s.e.name === 'print' || true ? '(void)' : ''}${ex(s.e)};`); break;
    }
  }
  L(`static const char* q_file_tab[] = {${modFiles.map(f => JSON.stringify(f)).join(', ') || '0'}};`);
  for (const d of implFns) {
    curFl = fileIdx(d._file);
    curRet = d.ret;
    L(`static ${ct(d.ret)} ${mangle(d.selfType + '_' + d.name)}(${d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ')}) {`);
    L('  q_depth_enter();');
    d.body.forEach(x => st(x, 1));
    if (d.needsTail) L('  q_fatal("function ended without return"); ' + (d.ret === 'void' ? '' : `return ${d.ret === 'float' ? '0.0' : d.ret === 'str' ? '(Str){0,0}' : d.ret === 'bool' ? 'false' : d.ret === 'int' ? '0' : '0'};`));
    L('  q_depth_leave();');
    L('}');
  }
  for (const c of closures) {
    curFl = fileIdx(c._file);
    curRet = c.ret; curCl = c; curCtx = c;
    L(`static ${ct0(c.ret)} ${mangle(c.name)}(void* q_env${c.params.map(p => ', ' + ct(p.t) + ' ' + mangle(p.n)).join('')}) {`);
    L('  q_depth_enter();');
    L(`  env_${c.name}* q_e = (env_${c.name}*)q_env; (void)q_e;`);
    c.body.forEach(x => st(x, 1));
    if (c.ret !== 'void') L(`  return ${c.ret === 'float' ? '0.0' : c.ret === 'str' ? '(Str){0,0}' : c.ret === 'bool' ? 'false' : c.ret === 'int' ? '0' : '0'};`);
    L('  q_depth_leave();');
    L('}');
    curCl = null; curCtx = null;
  }
  for (const d of fns.values()) {
    curFl = fileIdx(d._file);
    curRet = d.ret; curCtx = d;
    L(`static ${ct(d.ret)} ${mangle(d.name)}(${d.params.length ? d.params.map(p => ct(p.t) + ' ' + mangle(p.n)).join(', ') : 'void'}) {`);
    L('  q_depth_enter();');
    d.body.forEach(x => st(x, 1));
    if (d.needsTail) L('  q_fatal("function ended without return"); ' + (d.ret === 'void' ? '' : `return ${d.ret === 'float' ? '0.0' : d.ret === 'str' ? '(Str){0,0}' : d.ret === 'bool' ? 'false' : d.ret === 'int' ? '0' : '0'};`));
    L('  q_depth_leave();');
    L('}');
    curCtx = null;
  }
  const tests = prog.decls.filter(d => d.k === 'test');
  curFl = -1;
  tests.forEach((t, i) => { L(`static void q_test_${i}(void) {`); t.body.forEach(x => st(x, 1)); L('}'); });
  L(`int ${opts.mainName || 'main'}(int argc, char** argv) {`);
  L('  q_stack_base = (char*)__builtin_frame_address(0);');
  for (const [n, v] of info.globals) L(`  q_root(&${mangle(n)}, sizeof ${mangle(n)});`);
  L('  (void)argc; (void)argv; static char obuf[1<<16]; setvbuf(stdout, obuf, _IOFBF, sizeof obuf);');
  L(`  q_files = q_file_tab; q_file_n = ${modFiles.length};`);
  curFl = -1;
  if (opts.test) {
    prog.stmts.forEach(s => { if (s.k === 'let') L(`  ${mangle(s.name)} = ${adapt(s.e, s.t)};`); });
    tests.forEach((t, i) => { L(`  q_test_${i}(); printf("ok  %s\\n", ${JSON.stringify(t.name)});`); });
    L(`  printf("${tests.length} test(s) passed\\n"); fflush(stdout); return 0; }`);
  } else {
    // A let the optimizer hoisted out of a loop is not one of the globals the
    // checker declared, so main has to declare it here instead of assigning.
    prog.stmts.forEach(s => {
      if (s.k === 'let') L(info.globals.has(s.name) ? `  ${mangle(s.name)} = ${adapt(s.e, s.t)};` : `  ${ct(s.t)} ${mangle(s.name)} = ${adapt(s.e, s.t)};`);
      else st(s, 1);
    });
    L('  fflush(stdout); return 0; }');
  }
  return out.join('\n') + '\n';
}

module.exports = { emitC };
