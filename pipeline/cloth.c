/* Extended position-based dynamics for cloth (Macklin et al. 2016): stretch and bend constraints, distance-field collider with friction,
   particle self-collision on a spatial hash, optional internal pressure. Single thread, deterministic. */
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef double D;
typedef struct { const float *d; int n[3]; D o[3], h; } Sdf;
static D sample(const Sdf *s, const D *p, D *g) {
  D q[3]; int i[3]; for (int k = 0; k < 3; k++) { q[k] = (p[k] - s->o[k]) / s->h; if (q[k] < 0 || q[k] > s->n[k] - 1.001) { return 1; } i[k] = (int)q[k]; q[k] -= i[k]; }
  int a = s->n[1] * s->n[2], b = s->n[2]; const float *d = s->d + i[0] * (long)a + i[1] * b + i[2]; D x = q[0], y = q[1], z = q[2];
  D c000 = d[0], c001 = d[1], c010 = d[b], c011 = d[b + 1], c100 = d[a], c101 = d[a + 1], c110 = d[a + b], c111 = d[a + b + 1];
  D c00 = c000 * (1 - x) + c100 * x, c01 = c001 * (1 - x) + c101 * x, c10 = c010 * (1 - x) + c110 * x, c11 = c011 * (1 - x) + c111 * x;
  D v0 = c00 * (1 - y) + c10 * y, v1 = c01 * (1 - y) + c11 * y;
  g[0] = ((c100 - c000) * (1 - y) * (1 - z) + (c110 - c010) * y * (1 - z) + (c101 - c001) * (1 - y) * z + (c111 - c011) * y * z);
  g[1] = ((c10 - c00) * (1 - z) + (c11 - c01) * z); g[2] = v1 - v0; D l = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) + 1e-12; for (int k = 0; k < 3; k++) g[k] /= l;
  return v0 * (1 - z) + v1 * z;
}
#define HN (1 << 20)
static unsigned hsh(int a, int b, int c) { return ((unsigned)a * 73856093u ^ (unsigned)b * 19349663u ^ (unsigned)c * 83492791u) & (HN - 1); }
/* con: pairs (i,j); rest: length; comp: compliance (m/N). par: steps, dt, gx,gy,gz, damping, friction, thickness, self distance, self every, pressure, volume0, self friction */
void run(int n, D *x, const D *w, const D *x0, int m, const int *con, const D *rest, const D *comp, int nf, const int *tri, const float *sd, const int *sn, const D *so, D sh, const D *par, const D *pin) {
  Sdf s = { sd, { sn[0], sn[1], sn[2] }, { so[0], so[1], so[2] }, sh }; int steps = (int)par[0]; D dt = par[1], damp = par[5], mu = par[6], th = par[7], sr = par[8], P = par[10], V0 = par[11], mus = par[12]; int every = (int)par[9];
  D *p = malloc(sizeof(D) * 3 * n), *v = calloc(3 * n, sizeof(D)); int *head = malloc(sizeof(int) * HN), *next = malloc(sizeof(int) * n), *pr = malloc(sizeof(int) * 2 * 40 * (size_t)n), np = 0;
  for (int t = 0; t < steps; t++) {
    memcpy(p, x, sizeof(D) * 3 * n);
    if (P != 0) {
      D V = 0; for (int f = 0; f < nf; f++) { const D *a = x + 3 * tri[3 * f], *b = x + 3 * tri[3 * f + 1], *c = x + 3 * tri[3 * f + 2]; V += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
      V /= 6; D q = V0 > 0 ? P * (V0 / (V > 1e-6 ? V : 1e-6) - 1) : P; if (q < 0) q = 0;
      for (int f = 0; f < nf; f++) { int I[3] = { tri[3 * f], tri[3 * f + 1], tri[3 * f + 2] }; const D *a = x + 3 * I[0], *b = x + 3 * I[1], *c = x + 3 * I[2]; D u[3], z[3]; for (int k = 0; k < 3; k++) { u[k] = b[k] - a[k]; z[k] = c[k] - a[k]; } D N[3] = { u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0] }; for (int e = 0; e < 3; e++) for (int k = 0; k < 3; k++) v[3 * I[e] + k] += dt * w[I[e]] * q * N[k] / 6; }
    }
    for (int i = 0; i < n; i++) { if (w[i] <= 0) continue; for (int k = 0; k < 3; k++) { v[3 * i + k] = (v[3 * i + k] + dt * par[2 + k]) * damp; x[3 * i + k] += dt * v[3 * i + k]; } }
    for (int c = 0; c < m; c++) { int i = con[2 * c], j = con[2 * c + 1]; D W = w[i] + w[j]; if (W <= 0) continue; D *a = x + 3 * i, *b = x + 3 * j, d[3] = { a[0] - b[0], a[1] - b[1], a[2] - b[2] }, l = sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) + 1e-12, q = -(l - rest[c]) / (W + comp[c] / (dt * dt)) / l; for (int k = 0; k < 3; k++) { a[k] += w[i] * q * d[k]; b[k] -= w[j] * q * d[k]; } }
    if (sr > 0) {
      if (t % every == 0) {
        D R = sr * 1.5; memset(head, 255, sizeof(int) * HN); np = 0;
        for (int i = 0; i < n; i++) { unsigned h = hsh((int)floor(x[3 * i] / R), (int)floor(x[3 * i + 1] / R), (int)floor(x[3 * i + 2] / R)); next[i] = head[h]; head[h] = i; }
        for (int i = 0; i < n; i++) { int a = (int)floor(x[3 * i] / R), b = (int)floor(x[3 * i + 1] / R), c = (int)floor(x[3 * i + 2] / R), cnt = 0; for (int A = a - 1; A <= a + 1; A++) for (int B = b - 1; B <= b + 1; B++) for (int C = c - 1; C <= c + 1; C++) for (int j = head[hsh(A, B, C)]; j >= 0 && cnt < 40; j = next[j]) { if (j <= i) continue; D q = 0, r = 0; for (int k = 0; k < 3; k++) { D e = x[3 * i + k] - x[3 * j + k], g = x0[3 * i + k] - x0[3 * j + k]; q += e * e; r += g * g; } if (q < R * R && r > sr * sr * 1.6) { pr[2 * np] = i; pr[2 * np + 1] = j; np++; cnt++; } } }
      }
      for (int c = 0; c < np; c++) { int i = pr[2 * c], j = pr[2 * c + 1]; D W = w[i] + w[j]; if (W <= 0) continue; D *a = x + 3 * i, *b = x + 3 * j, d[3] = { a[0] - b[0], a[1] - b[1], a[2] - b[2] }, l = sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) + 1e-12; if (l >= sr) continue; D q = (sr - l) / W / l * .6; for (int k = 0; k < 3; k++) { a[k] += w[i] * q * d[k]; b[k] -= w[j] * q * d[k]; }
        for (int k = 0; k < 3; k++) { D r = ((a[k] - p[3 * i + k]) - (b[k] - p[3 * j + k])) * mus / W; a[k] -= w[i] * r; b[k] += w[j] * r; } }
    }
    for (int i = 0; i < n; i++) {
      if (w[i] <= 0) continue; D *a = x + 3 * i, g[3], d = sample(&s, a, g); if (d < th) { D c = th - d; if (c > .004) c = .004; D u[3], un = 0; for (int k = 0; k < 3; k++) { a[k] += c * g[k]; u[k] = a[k] - p[3 * i + k]; un += u[k] * g[k]; } D ut = 0; for (int k = 0; k < 3; k++) { u[k] -= un * g[k]; ut += u[k] * u[k]; } ut = sqrt(ut) + 1e-15; D f = mu * (c + 2e-6) / ut; if (f > 1) f = 1; for (int k = 0; k < 3; k++) a[k] -= u[k] * f; }
      if (pin[i] > 0) for (int k = 0; k < 3; k++) a[k] += (x0[3 * i + k] - a[k]) * pin[i];
      for (int k = 0; k < 3; k++) v[3 * i + k] = (a[k] - p[3 * i + k]) / dt;
    }
  }
  free(p); free(v); free(head); free(next); free(pr);
}
