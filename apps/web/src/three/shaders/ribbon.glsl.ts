export const lightRibbonVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uVelocity;
  uniform vec2 uPointer;
  uniform float uMode;

  varying vec2 vUv;
  varying float vWave;
  varying float vEdge;

  float hash(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  void main() {
    vUv = uv;
    vec3 pos = position;

    // uv.x goes 0..1 along ribbon length; uv.y goes 0..1 across ribbon thickness
    float t = uv.x;
    float centeredX = (t - 0.5) * 14.0;
    float bandY = (uv.y - 0.5) * 1.15;

    // Mode 0: Hero sweeping sculptural stage ribbon reacting to pointer
    float ptrDist = length(vec2(centeredX * 0.14, 0.0) - uPointer);
    float ptrWave = exp(-ptrDist * 1.9) * sin(t * 14.0 - uTime * 3.2) * 0.65;
    vec3 heroPos = vec3(
      centeredX,
      sin(t * 5.2 + uTime * 0.75) * 1.35 + cos(t * 9.0 - uTime * 0.5) * 0.35 + bandY * (0.9 + 0.35 * sin(t * 6.0 + uTime)) + ptrWave,
      cos(t * 4.5 + uTime * 0.6) * 1.1 + bandY * sin(t * 3.14159) * 0.7
    );

    // Mode 1: Straight luminous horizontal guide rail for Featured Concerts
    float velTilt = clamp(uVelocity * 0.015, -0.45, 0.45);
    vec3 railPos = vec3(
      centeredX * 1.15,
      -2.05 + sin(t * 6.28318 + uTime * 1.2) * 0.08 + bandY * 0.32 + (t - 0.5) * velTilt,
      0.15 * sin(t * 8.0 + uTime)
    );

    // Mode 2: Multi-harmonic audio waveform for Lineup section
    float amp = 0.25 + 0.85 * sin(t * 3.14159);
    float beat = sin(t * 28.0 - uTime * 3.4 + uPointer.x * 4.0) * 0.55
               + sin(t * 52.0 + uTime * 2.1) * 0.22
               + cos(t * 14.0 - uTime * 1.5) * 0.28;
    vec3 wavePos = vec3(
      centeredX,
      beat * amp * (1.0 + min(abs(uVelocity) * 0.02, 0.65)) + bandY * 0.42,
      sin(t * 12.0 + uTime) * 0.4
    );

    // Mode 3: Coiled framing loop around the 3D Ticket Showcase
    float angle = t * 6.28318 * 1.15 + uTime * 0.35;
    float rx = 4.2 + sin(angle * 3.0 + uTime) * 0.22;
    float ry = 2.4 + cos(angle * 2.0 - uTime) * 0.18;
    vec3 ticketPos = vec3(
      cos(angle) * rx + uPointer.x * 0.4,
      sin(angle) * ry + bandY * 0.42 + uPointer.y * 0.3,
      sin(angle * 2.0) * 0.65
    );

    // Mode 4: Converged radiant stage dot sitting near the footer brand mark
    float dotAngle = t * 6.28318 + uTime * 1.1;
    vec3 footerPos = vec3(
      -3.4 + cos(dotAngle) * (0.34 + bandY * 0.16),
      -1.6 + sin(dotAngle) * (0.34 + bandY * 0.16),
      0.4
    );

    // Smooth piecewise blend controlled by continuous scroll progress (0..1)
    float p = clamp(uProgress, 0.0, 1.0);
    float w01 = smoothstep(0.08, 0.24, p);
    float w12 = smoothstep(0.30, 0.48, p);
    float w23 = smoothstep(0.55, 0.72, p);
    float w34 = smoothstep(0.82, 0.96, p);

    pos = mix(heroPos, railPos, w01);
    pos = mix(pos, wavePos, w12);
    pos = mix(pos, ticketPos, w23);
    pos = mix(pos, footerPos, w34);

    // Subtle pointer parallax drift
    pos.x += uPointer.x * 0.35;
    pos.y += uPointer.y * 0.25;

    vWave = sin(t * 10.0 - uTime * 1.8) * 0.5 + 0.5;
    vEdge = 1.0 - abs(uv.y - 0.5) * 2.0;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const lightRibbonFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform vec3 uAccent;
  uniform vec3 uAccent2;

  varying vec2 vUv;
  varying float vWave;
  varying float vEdge;

  void main() {
    // Rich daylight stage ink palette: vibrant accent core + cobalt sheen + warm tangerine edges
    float shimmer = sin(vUv.x * 16.0 - uTime * 2.2) * 0.5 + 0.5;
    vec3 warmTone = mix(uAccent, vec3(1.0, 0.64, 0.24), shimmer * 0.35);
    vec3 color = mix(warmTone, uAccent2, smoothstep(0.45, 0.95, vUv.x) * 0.32 * (0.6 + 0.4 * vWave));

    // Soft silk falloff on ribbon edges + tapered ends (except when curled into footer dot)
    float endFade = mix(
      smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x),
      1.0,
      smoothstep(0.84, 0.96, uProgress)
    );
    float core = pow(clamp(vEdge, 0.0, 1.0), 0.72);
    // Subtle printed perforation dashes running along the center spine of the light ribbon
    float dash = 0.86 + 0.14 * step(0.35, fract(vUv.x * 46.0 - uTime * 0.6));

    float alpha = core * endFade * dash * 0.48;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(color, alpha);
  }
`;

export const heroBackdropVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const heroBackdropFragmentShader = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uHover;
  uniform vec2 uResolution;
  uniform vec2 uImageRes;

  varying vec2 vUv;

  vec2 coverUv(vec2 uv, vec2 res, vec2 imgRes) {
    float screenAspect = res.x / max(res.y, 1.0);
    float imgAspect = imgRes.x / max(imgRes.y, 1.0);
    vec2 scale = screenAspect > imgAspect
      ? vec2(1.0, imgAspect / screenAspect)
      : vec2(screenAspect / imgAspect, 1.0);
    return (uv - 0.5) * scale + 0.5;
  }

  void main() {
    vec2 uv = coverUv(vUv, uResolution, uImageRes);

    // Subtle pointer ripple displacement tailored for Daylight Stage (never darkens image)
    vec2 ptrUv = uPointer * 0.5 + 0.5;
    float dist = distance(vUv, ptrUv);
    float ripple = sin(dist * 24.0 - uTime * 3.4) * exp(-dist * 4.2) * 0.012 * (0.35 + 0.65 * uHover);
    vec2 dir = normalize(vUv - ptrUv + vec2(0.0001));
    vec2 displacedUv = clamp(uv + dir * ripple, 0.002, 0.998);

    // Chromatic micro-split along ripple crest
    float r = texture2D(uTexture, displacedUv + dir * ripple * 0.35).r;
    float g = texture2D(uTexture, displacedUv).g;
    float b = texture2D(uTexture, displacedUv - dir * ripple * 0.35).b;
    vec3 tex = vec3(r, g, b);

    // Bright daylight offset-print wash: lifts shadows into warm cream paper (#F5F1EA)
    vec3 paper = vec3(0.961, 0.945, 0.918);
    vec3 lifted = mix(tex, paper, 0.34);
    lifted = mix(lifted, max(lifted, paper * 0.86), 0.16);

    gl_FragColor = vec4(lifted, 1.0);
  }
`;
