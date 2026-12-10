// C source for image_write: writes a PNG (stored-deflate zlib, CRC32) or a binary PPM
// from an [int] array of RGB triples computed by Avelrik code. No image library, no deps.
module.exports = String.raw`
static uint32_t q_crc32(const unsigned char* b, size_t n, uint32_t c){
  static uint32_t t[256]; static int init = 0;
  if (!init) { for (uint32_t i = 0; i < 256; i++) { uint32_t v = i; for (int k = 0; k < 8; k++) v = (v & 1) ? 0xEDB88320u ^ (v >> 1) : v >> 1; t[i] = v; } init = 1; }
  c = ~c; for (size_t i = 0; i < n; i++) c = t[(c ^ b[i]) & 0xFF] ^ (c >> 8); return ~c;
}
static void q_put32(unsigned char* p, uint32_t v){ p[0] = (unsigned char)(v >> 24); p[1] = (unsigned char)(v >> 16); p[2] = (unsigned char)(v >> 8); p[3] = (unsigned char)v; }
static void q_png_chunk(FILE* f, const char* type, const unsigned char* d, uint32_t n){
  unsigned char h[8]; q_put32(h, n); memcpy(h + 4, type, 4); fwrite(h, 1, 8, f);
  if (n) fwrite(d, 1, n, f);
  unsigned char* b = (unsigned char*)malloc((size_t)n + 4); memcpy(b, type, 4); if (n) memcpy(b + 4, d, n);
  unsigned char c[4]; q_put32(c, q_crc32(b, (size_t)n + 4, 0)); fwrite(c, 1, 4, f); free(b);
}

// ---- a real deflate for the PNG writer
// Row filters (Sub, Up, Paeth) turn a smooth gradient into long runs of zeros,
// then a fixed-Huffman deflate with run-length matches at distance 1 squeezes
// those runs to a few bytes. No LZ77 hash chains: runs are what pixel data has.
typedef struct { unsigned char* p; size_t n, cap; unsigned int bits; int nbits; } q_bw;
static void q_bw_init(q_bw* b, size_t cap){ b->p = (unsigned char*)malloc(cap); b->n = 0; b->cap = cap; b->bits = 0; b->nbits = 0; }
static void q_bw_byte(q_bw* b, unsigned char v){ if (b->n < b->cap) b->p[b->n++] = v; }
// extra bits and block headers go in least-significant bit first
static void q_bw_bits(q_bw* b, unsigned int v, int n){ for (int i = 0; i < n; i++) { b->bits |= ((v >> i) & 1u) << b->nbits; if (++b->nbits == 8) { q_bw_byte(b, (unsigned char)b->bits); b->bits = 0; b->nbits = 0; } } }
// a Huffman code goes in most-significant bit first
static void q_bw_code(q_bw* b, unsigned int c, int n){ for (int i = n - 1; i >= 0; i--) { b->bits |= ((c >> i) & 1u) << b->nbits; if (++b->nbits == 8) { q_bw_byte(b, (unsigned char)b->bits); b->bits = 0; b->nbits = 0; } } }
static void q_bw_done(q_bw* b){ if (b->nbits) { q_bw_byte(b, (unsigned char)b->bits); b->bits = 0; b->nbits = 0; } }
static void q_bw_lit(q_bw* b, int sym){
  if (sym <= 143) q_bw_code(b, 0x30u + (unsigned int)sym, 8);
  else if (sym <= 255) q_bw_code(b, 0x190u + (unsigned int)(sym - 144), 9);
  else if (sym <= 279) q_bw_code(b, (unsigned int)(sym - 256), 7);
  else q_bw_code(b, 0xC0u + (unsigned int)(sym - 280), 8);
}
static const int q_len_base[29] = {3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258};
static const int q_len_extra[29] = {0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0};
static const int q_dst_base[30] = {1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577};
static const int q_dst_extra[30] = {0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13};
static void q_bw_match(q_bw* b, int len, int dist){
  int i = 28;
  while (i > 0 && q_len_base[i] > len) i--;
  q_bw_lit(b, 257 + i);
  if (q_len_extra[i]) q_bw_bits(b, (unsigned int)(len - q_len_base[i]), q_len_extra[i]);
  int d = 29;
  while (d > 0 && q_dst_base[d] > dist) d--;
  q_bw_code(b, (unsigned int)d, 5);
  if (q_dst_extra[d]) q_bw_bits(b, (unsigned int)(dist - q_dst_base[d]), q_dst_extra[d]);
}
// LZ77 over a 32 KiB window with a 16-deep hash chain, then fixed Huffman:
// the ordinary shape of a deflate encoder, small enough to live in one file
#define Q_HSIZE 16384
static void q_deflate_rle(q_bw* b, const unsigned char* d, size_t n){
  q_bw_bits(b, 1, 1);   // BFINAL
  q_bw_bits(b, 1, 2);   // fixed Huffman
  int* head = (int*)malloc(sizeof(int) * Q_HSIZE);
  int* prev = (int*)malloc(sizeof(int) * (n ? n : 1));
  if (!head || !prev) { free(head); free(prev); q_bw_lit(b, 256); q_bw_done(b); return; }
  for (int h = 0; h < Q_HSIZE; h++) head[h] = -1;
  size_t i = 0;
  while (i < n) {
    int best_len = 0, best_dist = 0;
    if (i + 2 < n) {
      unsigned h = ((unsigned)d[i] << 10 ^ (unsigned)d[i + 1] << 5 ^ (unsigned)d[i + 2]) & (Q_HSIZE - 1);
      int cand = head[h], chain = 16;
      while (cand >= 0 && chain-- > 0 && (size_t)(i - (size_t)cand) <= 32768) {
        int len = 0;
        while (len < 258 && i + (size_t)len < n && d[(size_t)cand + (size_t)len] == d[i + (size_t)len]) len++;
        if (len > best_len) { best_len = len; best_dist = (int)(i - (size_t)cand); if (len >= 258) break; }
        cand = prev[cand];
      }
      prev[i] = head[h];
      head[h] = (int)i;
    }
    if (best_len >= 3) {
      q_bw_match(b, best_len, best_dist);
      for (int k = 1; k < best_len; k++) {
        size_t at = i + (size_t)k;
        if (at + 2 < n) {
          unsigned h2 = ((unsigned)d[at] << 10 ^ (unsigned)d[at + 1] << 5 ^ (unsigned)d[at + 2]) & (Q_HSIZE - 1);
          prev[at] = head[h2];
          head[h2] = (int)at;
        }
      }
      i += (size_t)best_len;
    } else {
      q_bw_lit(b, d[i]);
      i++;
    }
  }
  q_bw_lit(b, 256);     // end of block
  q_bw_done(b);
  free(head); free(prev);
}
static int q_paeth(int a, int b, int c){ int p = a + b - c, pa = p > a ? p - a : a - p, pb = p > b ? p - b : b - p, pc = p > c ? p - c : c - p; if (pa <= pb && pa <= pc) return a; if (pb <= pc) return b; return c; }
// filter every row with whichever of None/Sub/Up/Paeth leaves the smallest
// signed sum, the usual PNG heuristic
static void q_png_filter(const unsigned char* raw, unsigned char* out, int64_t w, int64_t h, size_t stride){
  const size_t bpp = 3;
  for (int64_t y = 0; y < h; y++) {
    const unsigned char* row = raw + stride * (size_t)y + 1;
    const unsigned char* prev = y ? raw + stride * (size_t)(y - 1) + 1 : 0;
    unsigned char* dst = out + stride * (size_t)y;
    long best = -1; int bestf = 0;
    unsigned char* tmp = (unsigned char*)malloc((size_t)w * bpp);
    // PNG filter types: 0 none, 1 sub, 2 up, 4 paeth (3 is average, unused here)
    static const int q_filters[4] = {0, 1, 2, 4};
    for (int fi = 0; fi < 4; fi++) {
      const int f = q_filters[fi];
      long sum = 0;
      for (int64_t x = 0; x < w * bpp; x++) {
        int a = x >= (int64_t)bpp ? row[x - bpp] : 0;
        int b = prev ? prev[x] : 0;
        int c = (prev && x >= (int64_t)bpp) ? prev[x - bpp] : 0;
        int v;
        if (f == 0) v = row[x];
        else if (f == 1) v = row[x] - a;
        else if (f == 2) v = row[x] - b;
        else v = row[x] - q_paeth(a, b, c);
        unsigned char uv = (unsigned char)(v & 0xFF);
        tmp[x] = uv;
        sum += uv < 128 ? uv : 256 - uv;
      }
      if (best < 0 || sum < best) { best = sum; bestf = f; dst[0] = (unsigned char)f; memcpy(dst + 1, tmp, (size_t)w * bpp); }
    }
    free(tmp);
  }
}

static bool q_m_image_write(Str path, int64_t w, int64_t h, A_int* px){
  if (w <= 0 || h <= 0 || !px || px->n < w * h * 3) { fprintf(stderr, "image_write: needs %lld values for a %lldx%lld RGB image\n", (long long)(w * h * 3), (long long)w, (long long)h); return false; }
  size_t stride = (size_t)w * 3 + 1, raw_n = stride * (size_t)h;
  unsigned char* raw = (unsigned char*)malloc(raw_n); if (!raw) return false;
  for (int64_t y = 0; y < h; y++) {
    unsigned char* row = raw + stride * (size_t)y; row[0] = 0;
    for (int64_t x = 0; x < w; x++) for (int k = 0; k < 3; k++) {
      int64_t v = px->d[(y * w + x) * 3 + k]; if (v < 0) v = 0; if (v > 255) v = 255; row[1 + x * 3 + k] = (unsigned char)v;
    }
  }
  int ppm = path.n > 4 && strcmp(path.p + path.n - 4, ".ppm") == 0;
  FILE* f = fopen(q_z(path), "wb"); if (!f) { free(raw); return false; }
  if (ppm) {
    fprintf(f, "P6\n%lld %lld\n255\n", (long long)w, (long long)h);
    for (int64_t y = 0; y < h; y++) fwrite(raw + stride * (size_t)y + 1, 1, (size_t)w * 3, f);
    fclose(f); free(raw); return true;
  }
  static const unsigned char sig[8] = {137, 80, 78, 71, 13, 10, 26, 10};
  fwrite(sig, 1, 8, f);
  unsigned char ihdr[13]; q_put32(ihdr, (uint32_t)w); q_put32(ihdr + 4, (uint32_t)h);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  q_png_chunk(f, "IHDR", ihdr, 13);
  unsigned char* filt = (unsigned char*)malloc(raw_n);
  if (!filt) { fclose(f); free(raw); return false; }
  q_png_filter(raw, filt, w, h, stride);
  q_bw bw; q_bw_init(&bw, raw_n + raw_n / 2 + 4096);
  if (!bw.p) { fclose(f); free(raw); free(filt); return false; }
  q_deflate_rle(&bw, filt, raw_n);
  size_t k = 2 + bw.n + 4;
  unsigned char* z = (unsigned char*)malloc(k); if (!z) { fclose(f); free(raw); free(filt); free(bw.p); return false; }
  z[0] = 0x78; z[1] = 0x01;
  memcpy(z + 2, bw.p, bw.n);
  uint32_t a = 1, b = 0; for (size_t i = 0; i < raw_n; i++) { a = (a + filt[i]) % 65521; b = (b + a) % 65521; }
  q_put32(z + 2 + bw.n, (b << 16) | a);
  q_png_chunk(f, "IDAT", z, (uint32_t)k);
  q_png_chunk(f, "IEND", 0, 0);
  fclose(f); free(raw); free(filt); free(bw.p); free(z); return true;
}

static void q_put32le(unsigned char* p, uint32_t v){ p[0] = (unsigned char)v; p[1] = (unsigned char)(v >> 8); p[2] = (unsigned char)(v >> 16); p[3] = (unsigned char)(v >> 24); }
static bool q_m_wav_write(Str path, int64_t rate, A_int* s){
  FILE* f = fopen(q_z(path), "wb"); if (!f) return false;
  int64_t n = s->n; uint32_t data = (uint32_t)(n * 2);
  unsigned char h[44]; memcpy(h, "RIFF", 4); q_put32le(h + 4, 36 + data); memcpy(h + 8, "WAVEfmt ", 8);
  q_put32le(h + 16, 16); h[20] = 1; h[21] = 0; h[22] = 1; h[23] = 0;
  q_put32le(h + 24, (uint32_t)rate); q_put32le(h + 28, (uint32_t)(rate * 2)); h[32] = 2; h[33] = 0; h[34] = 16; h[35] = 0;
  memcpy(h + 36, "data", 4); q_put32le(h + 40, data);
  fwrite(h, 1, 44, f);
  for (int64_t i = 0; i < n; i++) {
    int64_t v = s->d[i]; if (v > 32767) v = 32767; if (v < -32768) v = -32768;
    unsigned char b[2]; b[0] = (unsigned char)(v & 0xFF); b[1] = (unsigned char)((v >> 8) & 0xFF); fwrite(b, 1, 2, f);
  }
  fclose(f); return true;
}
`;
