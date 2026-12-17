/** How long the pool takes to fade out; matches the `duration-1000` on its canvas */
const FADE_MS = 1000;

const VERTEX_SHADER = `
attribute vec2 corner;
void main() {
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

// Sunlight through pool water, laid over the page: a net of bright lines that drifts and folds over itself.
const FRAGMENT_SHADER = `
precision highp float;
uniform vec2 size;
uniform float time;

const float TAU = 6.2831853;
const float SPEED = 0.22;
const float SHARPNESS = 0.005;
// Screen pixels across one fold of the net, so the water looks the same on any screen
const float NET_SIZE = 620.0;
const vec3 SHADE = vec3(0.47, 0.60, 0.62);
const vec3 SUN = vec3(1.0, 0.99, 0.94);

float sunlight(vec2 point, float clock) {
  vec2 start = point * TAU - 250.0;
  vec2 bent = start;
  float gathered = 1.0;
  for (int fold = 0; fold < 5; fold++) {
    float phase = clock * (1.0 - 3.5 / float(fold + 1));
    bent = start + vec2(cos(phase - bent.x) + sin(phase + bent.y), sin(phase - bent.y) + cos(phase + bent.x));
    gathered += 1.0 / length(vec2(start.x / (sin(bent.x + phase) / SHARPNESS), start.y / (cos(bent.y + phase) / SHARPNESS)));
  }
  return pow(abs(1.17 - pow(gathered / 5.0, 1.4)), 8.0);
}

// Two nets at different sizes and angles, so the pattern never visibly repeats
float net(vec2 point, float clock) {
  vec2 turned = mat2(0.8, -0.6, 0.6, 0.8) * point;
  return 0.6 * sunlight(point * 0.7, clock) + 0.6 * sunlight(turned * 1.15 + 3.7, clock * 1.3);
}

void main() {
  vec2 inFrame = gl_FragCoord.xy / size;
  vec2 point = gl_FragCoord.xy / NET_SIZE;
  float clock = time * SPEED + 23.0;
  // The red light lands a touch apart from the blue, like real sun on a pool floor
  vec3 light = vec3(net(point + 0.002, clock), net(point, clock), net(point - 0.002, clock));
  vec3 shine = min(light * 1.3, 1.0);
  // Where the light is gathered away the paper sits in the water's shade
  float shade = 0.26 * (1.0 - shine.g);
  float alpha = shade + shine.g * (1.0 - shade);
  float nearBottom = smoothstep(0.0, 0.18, inFrame.y);
  gl_FragColor = vec4(SHADE * shade * (1.0 - shine) + SUN * shine, alpha) * nearBottom;
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

/**
 * Fades in a sunlit pool on `canvas`, which starts out transparent.
 * `fadeOut` lets it fade away, `stop` ends it at once.
 */
export function startPool(canvas: HTMLCanvasElement) {
  const idle = { fadeOut: () => {}, stop: () => {} };
  const gl = canvas.getContext("webgl", { antialias: false });
  if (!gl) return idle;

  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return idle;
  gl.useProgram(program);

  // One triangle that covers the whole canvas
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const size = gl.getUniformLocation(program, "size");
  const time = gl.getUniformLocation(program, "time");

  const startedAt = performance.now();
  let frame = 0;
  let fadeTimer = 0;

  const render = (now: number) => {
    // The light is soft, so one pixel per CSS pixel is plenty
    if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.uniform2f(size, canvas.width, canvas.height);
    gl.uniform1f(time, (now - startedAt) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frame = requestAnimationFrame(render);
  };
  frame = requestAnimationFrame(render);
  canvas.style.opacity = "1";

  const stop = () => {
    clearTimeout(fadeTimer);
    cancelAnimationFrame(frame);
    canvas.style.opacity = "";
  };
  const fadeOut = () => {
    canvas.style.opacity = "";
    fadeTimer = window.setTimeout(stop, FADE_MS);
  };
  return { fadeOut, stop };
}
