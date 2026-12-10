'use strict';
// The native AI call. Windows goes through winhttp (TLS, proxies and certificate
// checks are Windows' own); the plain C build on Linux uses curl, the same
// requirement the media built-ins already have.
//
// The key is read from AVELRIK_AI_KEY at run time. A compiled program must never
// carry a secret, so there is no compiled-in key and no default endpoint that
// takes one from the source.
module.exports = String.raw`
/* ---- AI calls: ask / ask_int / ask_float / ask_bool ---- */
static Str q_ai_esc(Str s){
  char* p = q_sa((size_t)s.n * 6 + 8); int64_t k = 0;
  for (int64_t i = 0; i < s.n; i++) {
    unsigned char c = (unsigned char)s.p[i];
    if (c == '"' || c == '\\') { p[k++] = '\\'; p[k++] = (char)c; }
    else if (c == '\n') { p[k++] = '\\'; p[k++] = 'n'; }
    else if (c == '\r') { p[k++] = '\\'; p[k++] = 'r'; }
    else if (c == '\t') { p[k++] = '\\'; p[k++] = 't'; }
    else if (c < 0x20) { k += snprintf(p + k, 8, "\\u%04x", c); }
    else p[k++] = (char)c;
  }
  p[k] = 0; return (Str){p, k};
}

static Str q_ai_unesc(const char* s, int64_t n){
  char* p = q_sa((size_t)n + 8); int64_t k = 0;
  for (int64_t i = 0; i < n; i++) {
    char c = s[i];
    if (c != '\\' || i + 1 >= n) { p[k++] = c; continue; }
    char d = s[++i];
    if (d == 'n') p[k++] = '\n';
    else if (d == 't') p[k++] = '\t';
    else if (d == 'r') p[k++] = '\r';
    else if (d == 'b') p[k++] = '\b';
    else if (d == 'f') p[k++] = '\f';
    else if (d == 'u') {
      if (i + 4 < n) {
        unsigned v = 0; int ok = 1;
        for (int j = 1; j <= 4; j++) {
          char h = s[i + j];
          v = v * 16 + (unsigned)(h >= '0' && h <= '9' ? h - '0' : h >= 'a' && h <= 'f' ? h - 'a' + 10 : h >= 'A' && h <= 'F' ? h - 'A' + 10 : (ok = 0, 0));
        }
        i += 4;
        if (ok) {
          if (v < 0x80) p[k++] = (char)v;
          else if (v < 0x800) { p[k++] = (char)(0xC0 | (v >> 6)); p[k++] = (char)(0x80 | (v & 0x3F)); }
          else { p[k++] = (char)(0xE0 | (v >> 12)); p[k++] = (char)(0x80 | ((v >> 6) & 0x3F)); p[k++] = (char)(0x80 | (v & 0x3F)); }
        }
      }
    }
    else p[k++] = d;
  }
  p[k] = 0; return (Str){p, k};
}

/* the first "text": "..." in a Gemini response, unescaped */
static Str q_ai_text_of(Str body){
  const char* s = body.p; int64_t n = body.n;
  for (int64_t i = 0; i + 7 < n; i++) {
    if (s[i] != '"' || memcmp(s + i + 1, "text", 4) != 0 || s[i + 5] != '"') continue;
    int64_t j = i + 6;
    while (j < n && (s[j] == ' ' || s[j] == '\t')) j++;
    if (j >= n || s[j] != ':') continue;
    j++;
    while (j < n && (s[j] == ' ' || s[j] == '\t')) j++;
    if (j >= n || s[j] != '"') continue;
    j++;
    int64_t st = j;
    for (; j < n; j++) { if (s[j] == '\\') { j++; continue; } if (s[j] == '"') break; }
    return q_ai_unesc(s + st, j - st);
  }
  return (Str){"", 0};
}

#ifdef _WIN32
#include <winhttp.h>
static wchar_t* q_ai_w(Str s){
  int n = MultiByteToWideChar(CP_UTF8, 0, s.p, (int)s.n, 0, 0);
  wchar_t* w = (wchar_t*)q_sa((size_t)(n + 1) * sizeof(wchar_t));
  if (n > 0) MultiByteToWideChar(CP_UTF8, 0, s.p, (int)s.n, w, n);
  w[n] = 0; return w;
}
static Str q_ai_http(Str url, Str key, Str body){
  Str empty = {"", 0};
  if (url.n < 10) return empty;
  int64_t i = 0;
  while (i < url.n && url.p[i] != ':') i++;
  if (i + 2 >= url.n || url.p[i + 1] != '/' || url.p[i + 2] != '/') return empty;
  int64_t hs = i + 3, he = hs;
  while (he < url.n && url.p[he] != '/' && url.p[he] != '?') he++;
  Str host = {url.p + hs, he - hs};
  Str path = {url.p + he, url.n - he};
  if (path.n == 0) { path.p = (char*)"/"; path.n = 1; }
  int secure = !(url.n > 5 && url.p[4] == ':' && memcmp(url.p, "http:", 5) == 0);
  wchar_t* whost = q_ai_w(host);
  wchar_t* wpath = q_ai_w(path);
  char hb[1024];
  int hn = snprintf(hb, sizeof hb, "content-type: application/json\r\n");
  if (key.n > 0) hn += snprintf(hb + hn, sizeof hb - (size_t)hn, "x-goog-api-key: %.*s\r\n", (int)key.n, key.p);
  wchar_t* whdr = q_ai_w((Str){hb, hn});
  HINTERNET ses = WinHttpOpen(L"Avelrik/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
  if (!ses) return empty;
  WinHttpSetTimeouts(ses, 15000, 15000, 30000, 60000);
  HINTERNET con = WinHttpConnect(ses, whost, secure ? INTERNET_DEFAULT_HTTPS_PORT : INTERNET_DEFAULT_HTTP_PORT, 0);
  if (!con) { WinHttpCloseHandle(ses); return empty; }
  HINTERNET req = WinHttpOpenRequest(con, L"POST", wpath, 0, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, secure ? WINHTTP_FLAG_SECURE : 0);
  if (!req) { WinHttpCloseHandle(con); WinHttpCloseHandle(ses); return empty; }
  Str out = empty;
  if (WinHttpSendRequest(req, whdr, (DWORD)-1L, (LPVOID)body.p, (DWORD)body.n, (DWORD)body.n, 0) &&
      WinHttpReceiveResponse(req, 0)) {
    char* buf = q_sa(1 << 16); int64_t n = 0, cap = 1 << 16;
    DWORD avail = 0, got = 0;
    do {
      avail = 0;
      if (!WinHttpQueryDataAvailable(req, &avail) || !avail) break;
      if (n + (int64_t)avail + 1 > cap) { int64_t nc = cap * 2; while (nc < n + (int64_t)avail + 1) nc *= 2; char* nb = q_sa((size_t)nc); memcpy(nb, buf, (size_t)n); buf = nb; cap = nc; }
      if (!WinHttpReadData(req, buf + n, avail, &got) || !got) break;
      n += (int64_t)got;
    } while (avail > 0);
    buf[n] = 0;
    out = (Str){buf, n};
  }
  WinHttpCloseHandle(req); WinHttpCloseHandle(con); WinHttpCloseHandle(ses);
  return out;
}
#else
#include <unistd.h>
static Str q_ai_http(Str url, Str key, Str body){
  char bf[64], cf[64], of[64];
  snprintf(bf, sizeof bf, "avelrik_ai_body_%ld.tmp", (long)getpid());
  snprintf(cf, sizeof cf, "avelrik_ai_cfg_%ld.tmp", (long)getpid());
  snprintf(of, sizeof of, "avelrik_ai_out_%ld.tmp", (long)getpid());
  q_file_write((Str){bf, (int64_t)strlen(bf)}, body);
  char cfg[1024];
  int cn = snprintf(cfg, sizeof cfg, "header = \"content-type: application/json\"\n");
  if (key.n > 0) cn += snprintf(cfg + cn, sizeof cfg - (size_t)cn, "header = \"x-goog-api-key: %.*s\"\n", (int)key.n, key.p);
  q_file_write((Str){cf, (int64_t)strlen(cf)}, (Str){cfg, cn});
  q_sys("curl -sS --max-time 60 -X POST -K %s --data-binary @%s -o %s %s", q_q((Str){cf, (int64_t)strlen(cf)}).p, q_q((Str){bf, (int64_t)strlen(bf)}).p, q_q((Str){of, (int64_t)strlen(of)}).p, q_q(url).p);
  Str out = q_file_read((Str){of, (int64_t)strlen(of)});
  remove(cf); remove(bf); remove(of);
  return out;
}
#endif

static Str q_ai_ask(Str prompt){
  /* AVELRIK_* with the old QALAM_* names as a temporary fallback */
  const char* key = getenv("AVELRIK_AI_KEY"); if (!key) key = getenv("QALAM_AI_KEY");
  const char* model = getenv("AVELRIK_AI_MODEL"); if (!model) model = getenv("QALAM_AI_MODEL");
  const char* urlenv = getenv("AVELRIK_AI_URL"); if (!urlenv) urlenv = getenv("QALAM_AI_URL");
  if (!model) model = "gemini-3.1-flash-lite";
  char url[512];
  if (urlenv && *urlenv) snprintf(url, sizeof url, "%s", urlenv);
  else snprintf(url, sizeof url, "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent", model);
  Str e = q_ai_esc(prompt);
  char* b = q_sa((size_t)e.n + 128);
  int64_t k = snprintf(b, (size_t)e.n + 128, "{\"contents\":[{\"parts\":[{\"text\":\"");
  memcpy(b + k, e.p, (size_t)e.n); k += e.n;
  k += snprintf(b + k, 64, "\"}]}]}");
  Str resp = q_ai_http((Str){url, (int64_t)strlen(url)}, (Str){(char*)(key ? key : ""), (int64_t)(key ? strlen(key) : 0)}, (Str){b, k});
  if (!resp.n) q_fatal("the AI endpoint answered nothing (is AVELRIK_AI_KEY set, and is curl installed?)");
  return q_ai_text_of(resp);
}

static Str q_ai_hint(Str prompt, const char* hint){
  int64_t n = prompt.n + (int64_t)strlen(hint) + 2;
  char* p = q_sa((size_t)n);
  memcpy(p, prompt.p, (size_t)prompt.n);
  p[prompt.n] = '\n';
  memcpy(p + prompt.n + 1, hint, strlen(hint));
  return (Str){p, prompt.n + 1 + (int64_t)strlen(hint)};
}

static int64_t q_ai_int(Str prompt){
  Str a = {"", 0};
  for (int t = 0; t < 3; t++) {
    a = q_ai_ask(q_ai_hint(prompt, "Answer with one integer only."));
    const char* s = q_z(a);
    for (const char* p = s; *p; p++) {
      if (*p == '-' || (*p >= '0' && *p <= '9')) {
        char* end = 0; long long v = strtoll(p, &end, 10);
        if (end && end != p) return (int64_t)v;
      }
    }
  }
  q_fatal("the AI did not return a valid int");
  return 0;
}

static double q_ai_float(Str prompt){
  Str a = {"", 0};
  for (int t = 0; t < 3; t++) {
    a = q_ai_ask(q_ai_hint(prompt, "Answer with one number only."));
    const char* s = q_z(a);
    for (const char* p = s; *p; p++) {
      if (*p == '-' || (*p >= '0' && *p <= '9')) {
        char* end = 0; double v = strtod(p, &end);
        if (end && end != p) return v;
      }
    }
  }
  q_fatal("the AI did not return a valid float");
  return 0;
}

static bool q_ai_bool(Str prompt){
  Str a = {"", 0};
  for (int t = 0; t < 3; t++) {
    a = q_ai_ask(q_ai_hint(prompt, "Answer with exactly true or false."));
    char low[512]; int64_t n = a.n < 511 ? a.n : 511;
    for (int64_t i = 0; i < n; i++) { char c = a.p[i]; low[i] = (c >= 'A' && c <= 'Z') ? (char)(c - 'A' + 'a') : c; }
    low[n] = 0;
    if (strstr(low, "true") || strstr(low, "yes")) return true;
    if (strstr(low, "false") || strstr(low, "no")) return false;
  }
  q_fatal("the AI did not return a valid bool");
  return false;
}
`;
