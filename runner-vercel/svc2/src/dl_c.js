// C source for the download built-ins: the program hands the person a finished
// file. On native that is a file next to the program; the same call in the
// browser saves it through the page, so a model or an animation made in the
// playground downloads the same way an installed build writes it.
//
// Two pieces, because the byte form needs the [int] array type the compiler
// only emits when a program uses one: TEXT goes with the prelude, BYTES goes
// next to the image writer, after the array typedefs.
const TEXT = String.raw`
static bool q_dl_put(Str name, const unsigned char* p, size_t n){
  const char* path = q_z(name);
  FILE* f = fopen(path, "wb");
  if (!f) { fprintf(stderr, "download: cannot write %s\n", path); return false; }
  if (n) fwrite(p, 1, n, f);
  if (fclose(f) != 0) return false;
  return true;
}
static bool q_dl_text(Str name, Str body){ return q_dl_put(name, (const unsigned char*)body.p, (size_t)body.n); }
`;

const BYTES = String.raw`
static bool q_dl_bytes(Str name, A_int* b){
  if (!b) return false;
  unsigned char* tmp = (unsigned char*)malloc((size_t)(b->n > 0 ? b->n : 1));
  if (!tmp) return false;
  for (int64_t i = 0; i < b->n; i++) { int64_t v = b->d[i]; if (v < 0) v = 0; if (v > 255) v = 255; tmp[i] = (unsigned char)v; }
  bool ok = q_dl_put(name, tmp, (size_t)b->n);
  free(tmp);
  return ok;
}
`;

module.exports = { TEXT, BYTES };
