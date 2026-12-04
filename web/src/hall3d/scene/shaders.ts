/** GLSL for the hall's painted surfaces: the two paintings and the sky dome. Colours are authored in sRGB. */

const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = r * p * 2.03;
    a *= 0.5;
  }
  return v;
}
/* Short directional strokes, like a loaded brush dragged across the canvas. */
float strokes(vec2 uv, float angle) {
  mat2 r = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
  vec2 q = r * uv;
  return noise(q * vec2(28.0, 260.0)) * 0.6 + noise(q * vec2(60.0, 520.0)) * 0.4;
}
float stars(vec2 uv, vec2 grid, float density) {
  vec2 g = uv * grid;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  vec2 off = vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5;
  float d = length(f - off * 0.7);
  float on = step(1.0 - density, h);
  float size = 0.05 + 0.12 * hash(id + 1.9);
  return on * (smoothstep(size, 0.0, d) + 0.25 * smoothstep(size * 4.0, 0.0, d));
}
`

/** "Nébuleuse 2046": a domain-warped emission nebula with dust lanes, a star field and canvas texture. */
export const NEBULA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLight;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 uv = vUv + (strokes(vUv, 0.6) - 0.5) * 0.004;
  vec2 p = (uv - 0.5) * vec2(1.5, 1.0) * 2.6;
  float t = uTime * 0.015;
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3)));
  vec2 r = vec2(fbm(p + 3.5 * q + vec2(1.7, 9.2) + t), fbm(p + 3.5 * q + vec2(8.3, 2.8)));
  float f = fbm(p + 3.8 * r);

  vec3 col = vec3(0.012, 0.016, 0.05);
  col = mix(col, vec3(0.16, 0.06, 0.32), smoothstep(0.25, 0.7, f));
  col = mix(col, vec3(0.78, 0.24, 0.42), smoothstep(0.45, 1.0, f * length(q) * 1.4));
  col = mix(col, vec3(0.16, 0.62, 0.72), smoothstep(0.55, 0.95, r.x) * 0.55);
  col += vec3(1.0, 0.72, 0.42) * pow(smoothstep(0.55, 0.95, f), 3.0) * 1.3;

  float dust = smoothstep(0.42, 0.72, fbm(p * 1.6 + r * 2.2 + 3.1));
  col *= mix(1.0, 0.18, dust * smoothstep(0.25, 0.75, f));

  vec2 core = vec2(0.58, 0.46);
  col += vec3(1.0, 0.86, 0.66) * exp(-length((uv - core) * vec2(1.5, 1.0)) * 14.0) * 0.9;

  col += vec3(1.0, 0.95, 0.9) * stars(uv, vec2(300.0, 200.0), 0.03) * 0.8;
  col += vec3(0.8, 0.9, 1.0) * stars(uv + 0.37, vec2(90.0, 60.0), 0.02) * 1.2;

  float shade = 0.9 + 0.12 * strokes(uv, 0.6);
  col *= shade * uLight;
  col *= 1.0 - 0.35 * pow(length((vUv - 0.5) * vec2(1.1, 1.3)), 2.0);
  gl_FragColor = vec4(col, 1.0);
}
`

/** "Aube sur la banquise": an arctic dawn — low sun, lit clouds, snowy ridges, a still sea with ice floes. */
export const DAWN_FRAG = /* glsl */ `
uniform float uTime;
uniform float uLight;
varying vec2 vUv;
${NOISE}
const float AR = 1.5;
const float HORIZON = 0.4;

vec3 skyAt(vec2 uv, vec2 sun) {
  float hy = clamp((uv.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  vec3 sky = mix(vec3(1.0, 0.8, 0.55), vec3(0.95, 0.56, 0.5), smoothstep(0.0, 0.3, hy));
  sky = mix(sky, vec3(0.42, 0.4, 0.64), smoothstep(0.25, 0.7, hy));
  sky = mix(sky, vec3(0.13, 0.17, 0.36), smoothstep(0.65, 1.0, hy));
  float ds = length((uv - sun) * vec2(AR, 1.0));
  sky += vec3(1.0, 0.78, 0.5) * exp(-ds * 6.0) * 0.7;
  float c = fbm(vec2(uv.x * 3.0 + uTime * 0.004, uv.y * 11.0));
  float band = smoothstep(HORIZON + 0.06, HORIZON + 0.22, uv.y) * smoothstep(0.98, 0.62, uv.y);
  float cm = smoothstep(0.48, 0.78, c) * band;
  vec3 lit = mix(vec3(0.5, 0.36, 0.52), vec3(1.0, 0.68, 0.5), clamp(1.6 - hy * 2.2, 0.0, 1.0));
  lit += vec3(1.0, 0.8, 0.55) * exp(-ds * 3.5) * 0.6;
  sky = mix(sky, lit, cm * 0.9);
  return sky;
}

float ridge(float x, float base, float amp, float seed) {
  float r = 1.0 - abs(2.0 * fbm(vec2(x * 3.2 + seed, seed)) - 1.0);
  return base + amp * r * r + amp * 0.25 * fbm(vec2(x * 18.0, seed));
}

void main() {
  vec2 uv = vUv + (strokes(vUv, 0.05) - 0.5) * vec2(0.003, 0.002);
  vec2 sun = vec2(0.63, HORIZON + 0.075);
  vec3 col = skyAt(uv, sun);
  float ds = length((uv - sun) * vec2(AR, 1.0));
  col = mix(col, vec3(1.0, 0.96, 0.85), smoothstep(0.034, 0.028, ds));

  float far = ridge(uv.x, HORIZON + 0.01, 0.22, 3.0);
  if (uv.y > HORIZON && uv.y < far) {
    float h = (uv.y - HORIZON) / (far - HORIZON);
    vec3 rock = mix(vec3(0.42, 0.42, 0.6), vec3(0.62, 0.55, 0.7), h);
    float snow = smoothstep(0.45, 0.8, h + 0.3 * fbm(uv * vec2(40.0, 18.0)));
    vec3 snowCol = mix(vec3(0.78, 0.74, 0.88), vec3(1.0, 0.82, 0.72), smoothstep(0.3, 1.0, uv.x));
    col = mix(rock, snowCol, snow);
    col = mix(col, skyAt(uv, sun), 0.35);
  }
  float near = ridge(uv.x + 0.4, HORIZON + 0.02, 0.06, 7.0);
  if (uv.y > HORIZON && uv.y < near && uv.x < 0.48) {
    float h = (uv.y - HORIZON) / (near - HORIZON);
    float lightSide = smoothstep(-0.01, 0.01, fbm(uv * vec2(30.0, 12.0)) - 0.5 + (uv.x - 0.2));
    col = mix(vec3(0.5, 0.52, 0.7), vec3(1.0, 0.86, 0.78), 0.4 + 0.5 * lightSide * h);
  }

  if (uv.y < HORIZON) {
    float d = HORIZON - uv.y;
    float wave = (noise(vec2(uv.x * 30.0, uv.y * 420.0 / (d * 6.0 + 0.3))) - 0.5) * 0.012;
    vec3 refl = skyAt(vec2(uv.x + wave, HORIZON + d * 1.4), sun);
    vec3 deep = vec3(0.1, 0.18, 0.32);
    col = mix(refl * vec3(0.78, 0.84, 0.95), deep, smoothstep(0.0, 0.4, d));
    float path = exp(-abs(uv.x - sun.x) * 10.0 / (d * 4.0 + 0.15));
    float glint = step(0.62, noise(vec2(uv.x * 140.0, uv.y * 900.0)));
    col += vec3(1.0, 0.82, 0.55) * path * glint * 0.9;

    // Ground-plane projection: floes shrink and crowd towards the horizon.
    vec2 ground = vec2((uv.x - 0.5) / (d + 0.02), 1.0 / (d + 0.02));
    float floe = fbm(ground * vec2(0.9, 0.35) + 2.0);
    float ice = smoothstep(0.6, 0.63, floe) * smoothstep(0.015, 0.05, d);
    vec3 iceCol = mix(vec3(0.78, 0.86, 0.96), vec3(1.0, 0.9, 0.82), smoothstep(0.3, 0.9, uv.x));
    iceCol *= 0.85 + 0.15 * noise(uv * vec2(200.0, 400.0));
    col = mix(col, iceCol, ice);
    float edge = smoothstep(0.58, 0.6, floe) - smoothstep(0.6, 0.62, floe);
    col = mix(col, vec3(0.3, 0.42, 0.6), edge * 0.6 * smoothstep(0.02, 0.05, d));
  }

  float shade = 0.9 + 0.12 * strokes(uv, 0.05);
  col *= shade * uLight;
  col *= 1.0 - 0.3 * pow(length((vUv - 0.5) * vec2(1.1, 1.3)), 2.0);
  gl_FragColor = vec4(col, 1.0);
}
`

/** Faint nebulae and the band of the galaxy, so space reads as deep blue rather than flat black. */
export const SKY_FRAG = /* glsl */ `
varying vec2 vUv;
${NOISE}
void main() {
  float lon = (vUv.x - 0.5) * 6.2831853;
  float lat = (vUv.y - 0.5) * 3.1415926;
  vec3 d = vec3(sin(lon) * cos(lat), sin(lat), -cos(lon) * cos(lat));
  vec2 p = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
  float band = exp(-pow((d.y - 0.35 * sin(p.x * 0.8 + 0.6)) * 3.2, 2.0));
  float f = fbm(p * 2.2 + 4.0);
  float g = fbm(p * 5.0 + f * 1.5);
  vec3 col = mix(vec3(0.02, 0.03, 0.075), vec3(0.05, 0.07, 0.15), smoothstep(-0.4, 0.8, d.y));
  col += vec3(0.16, 0.12, 0.3) * band * smoothstep(0.35, 0.8, g) * 0.9;
  col += vec3(0.1, 0.22, 0.32) * smoothstep(0.55, 0.85, f) * 0.45;
  col += vec3(0.32, 0.18, 0.12) * band * smoothstep(0.6, 0.9, g * f * 1.6) * 0.5;
  col *= 1.0 - 0.5 * smoothstep(0.55, 0.75, fbm(p * 7.0 + 9.0)) * band;
  gl_FragColor = vec4(col, 1.0);
}
`
