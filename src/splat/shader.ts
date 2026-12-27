/**
 * Crops in the library's own shaders. Cutting by the centre alone leaves large splats sticking out over the edge, so
 * each pixel is tested: a splat is taken as the flat piece it stands for (for each pixel, the most likely depth
 * inside the Gaussian), which is exact for flat splats and close for round ones.
 * Pure text: shader.test.ts checks that the installed version still has the lines that are changed.
 */

const SHARED = `
uniform sampler2D uCrops;
uniform int uCropRows;
uniform vec4 uSection;
/* Metres to the edge of what is shown, positive inside; crops.ts does the same sum. Row: see crops.ts, pack. */
float polisShown(vec3 w, float reach) {
  float kept = -1e9; float gone = 1e9; bool any = false;
  vec2 p = vec2(w.x, -w.z);
  for (int r = 0; r < uCropRows; r++) {
    vec4 head = texelFetch(uCrops, ivec2(0, r), 0);
    vec4 box = texelFetch(uCrops, ivec2(1, r), 0);
    vec2 out2 = max(box.xy - p, p - box.zw);
    float away = max(out2.x, out2.y);
    float d;
    if (away > reach) d = -away;
    else {
      float d2 = 1e12; bool inside = false;
      int n = int(head.x);
      for (int i = 0; i < n; i++) {
        vec4 s = texelFetch(uCrops, ivec2(2 + i, r), 0);
        vec2 e = s.zw - s.xy; vec2 q = p - s.xy;
        vec2 m = q - e * clamp(dot(q, e) / max(dot(e, e), 1e-9), 0.0, 1.0);
        d2 = min(d2, dot(m, m));
        if ((s.y > p.y) != (s.w > p.y) && q.x < q.y / e.y * e.x) inside = !inside;
      }
      d = inside ? sqrt(d2) : -sqrt(d2);
    }
    d = min(d, min(w.y - head.z, head.w - w.y));
    if (head.y > 0.5) { any = true; kept = max(kept, d); } else gone = min(gone, -d);
  }
  float s = min(any ? kept : 1e9, gone);
  return dot(uSection.xyz, uSection.xyz) > 0.0 ? min(s, dot(uSection.xyz, w) + uSection.w) : s;
}
`;

export const VERTEX_LINES = ['void main() {', '    vNdc = ndc;\n    gl_Position = vec4(ndc.xy * clipCenter.w, clipCenter.zw);'];
export const FRAGMENT_LINES = ['void main() {', '    if (encodeLinear) {'];

const VERTEX_END = `
    {
      /* From the pixel back to the splat: its depth there is the mean of the Gaussian along the line of sight. */
      vec2 px = pixelOffset;
      vec2 k = vec2(dot(cov3D[2], J[0]), dot(cov3D[2], J[1]));
      vec2 q = vec2(d * px.x - b * px.y, a * px.y - b * px.x) / det;
      float dz = isOrthographic ? dot(k, q) : -dot(k, q);
      float z = viewCenter.z;
      vec2 dxy = isOrthographic ? px / focal : (px / focal - viewCenter.xy * dz / (z * z)) * -z;
      vPolis = (uPolisCamera * vec4(viewCenter + vec3(dxy, dz), 1.0)).xyz;
      vPolisCut = 0.0;
      if (uCropRows > 0 || dot(uSection.xyz, uSection.xyz) > 0.0) {
        float reach = max(scales.x, max(scales.y, scales.z)) * adjustedStdDev;
        vec3 middle = (uPolisCamera * vec4(viewCenter, 1.0)).xyz;
        float s = polisShown(middle, reach);
        /* The library gives a whole splat the depth of its centre: one centred before the section, or less than 15 cm behind, would lie over the cut faces. */
        if (dot(uSection.xyz, uSection.xyz) > 0.0 && dot(uSection.xyz, middle) + uSection.w < 0.15) s = -1e9;
        if (s < -reach) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        else if (s < reach) vPolisCut = 1.0;
      }
    }
`;

const FRAGMENT_END = `
    if (vPolisCut > 0.5) {
      float s = polisShown(vPolis, 1.0);
      rgba.a *= clamp(s / max(polisPixel, 1e-5) + 0.5, 0.0, 1.0);
      if (rgba.a < minAlpha) discard;
    }
    if (uPolisPick) {
      /* The nearest splat that is dense enough, not a mean of all those behind each other. */
      if (rgba.a < 0.3) discard;
      fragColor = vec4(vPolis, 1.0);
      return;
    }
`;

function put(code: string, [start, line]: string[], before: string, inside: string, end: string, after: boolean): string {
  if (code.split(start).length !== 2 || code.split(line).length !== 2) throw new Error('Spark: shader changed, crops cannot be added');
  // A function, so that "$" in the text means nothing.
  return code.replace(line, () => (after ? line + end : end + line)).replace(start, () => before + start + inside);
}

export const withCrops = (vertex: string, fragment: string): { vertex: string; fragment: string } => ({
  vertex: put(vertex, VERTEX_LINES, `${SHARED}uniform mat4 uPolisCamera;\nout vec3 vPolis;\nflat out float vPolisCut;\n`, '', VERTEX_END, true),
  fragment: put(fragment, FRAGMENT_LINES, `precision highp sampler2D;\n${SHARED}uniform bool uPolisPick;\nin vec3 vPolis;\nflat in float vPolisCut;\n`,
    '\n    float polisPixel = length(fwidth(vPolis));', FRAGMENT_END, false),
});
