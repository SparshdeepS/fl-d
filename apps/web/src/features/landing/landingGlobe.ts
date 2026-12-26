/**
 * The landing descent from orbit to Houston, drawn straight down in one WebGL2 pass.
 *
 * The camera follows a single fixed path, so every image it needs is known in
 * advance. The bundled world map is enough to start; sharper levels fade in over
 * it as they arrive, and scrolling never waits for a download.
 */
import { HOUSTON_ARCHIVE_LAYERS } from '../earth/archiveLayers';

export interface LandingGlobe {
  /** 0 is the whole planet, 1 is Houston. */
  update(descent: number, visible: boolean): void;
  destroy(): void;
}

type Bounds = readonly [west: number, south: number, east: number, north: number];
/** Saturation, brightness, contrast, gamma. */
type Grade = readonly [number, number, number, number];
type Patch = {
  bounds: Bounds;
  mesh: { vertices: WebGLVertexArrayObject; count: number };
  texture: WebGLTexture;
  grade: Grade;
  feather: number;
  /** Aerial photos stay hidden until the view is within this many patch widths. */
  revealAt?: number;
  loadedAt: number;
};

const RAD = Math.PI / 180;
const EARTH_RADIUS = 6_371_000;
const HOUSTON = { lon: -95.37 * RAD, lat: 29.76 * RAD };
const ORBIT = { lat: 23 * RAD, height: 20_000_000 / EARTH_RADIUS };
const STREET_HEIGHT = 60_000 / EARTH_RADIUS;
const HALF_FIELD = Math.tan(30 * RAD);
const FADE_MS = 450;
const MAX_PIXELS = 5_000_000;

const WORLD: Bounds = [-180, -90, 180, 90];
const WORLD_GRADE: Grade = [0.9, 0.92, 1.05, 1];
const REGION_GRADE: Grade = [0.8, 1.2, 1, 1.12];
// Satellite color settles toward the muted aerial photos before they appear.
const ARRIVAL_GRADE: Grade = [0.34, 0.92, 0.92, 1.12];
const AERIAL_GRADE: Grade = [0.48, 0.79, 1.13, 1.12];

// NASA Blue Marble, served by USGS. Level 9 and up are aerial photos with gaps offshore.
const TILE_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile';
const TILE_LEVELS = [3, 4, 5, 6, 7, 8];
const TILE_SPAN = 4;
const PREVIEW_SLOT = 1 + TILE_LEVELS.length;
const TILE_SIZE = 256;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smoothstep = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const mercator = (lat: number) => 0.5 - Math.asinh(Math.tan(lat)) / (2 * Math.PI);
const latitude = (y: number) => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));

export function cameraAt(descent: number) {
  const eased = smoothstep(0, 1, descent);
  // Interpolate the logarithm of height so the zoom rate looks constant.
  const height = Math.exp(Math.log(ORBIT.height) * (1 - eased) + Math.log(STREET_HEIGHT) * eased);
  // Close the gap to Houston in step with height, or the view drifts out over the Gulf.
  const remaining = (height - STREET_HEIGHT) / (ORBIT.height - STREET_HEIGHT);
  return { lat: HOUSTON.lat + (ORBIT.lat - HOUSTON.lat) * remaining, height };
}

/** The four-by-four block of map tiles centered as closely as possible on Houston. */
export function tileBlock(level: number) {
  const count = 2 ** level;
  const column = Math.round((HOUSTON.lon / (2 * Math.PI) + 0.5) * count) - TILE_SPAN / 2;
  const row = Math.round(mercator(HOUSTON.lat) * count) - TILE_SPAN / 2;
  const lon = (x: number) => x / count * 360 - 180;
  const bounds: Bounds = [
    lon(column), latitude((row + TILE_SPAN) / count) / RAD,
    lon(column + TILE_SPAN), latitude(row / count) / RAD,
  ];
  return { column, row, bounds };
}

const VERTEX = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
uniform vec3 eye;
uniform vec2 turn;
uniform vec2 lens;
out vec3 toEye;
out vec3 surface;
out vec2 at;
void main() {
  vec3 offset = position - eye;
  vec3 view = vec3(offset.x, turn.x * offset.y - turn.y * offset.z, turn.y * offset.y + turn.x * offset.z);
  gl_Position = vec4(view.xy / lens, 0.0, -view.z);
  toEye = -offset;
  surface = normal;
  at = uv;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform vec4 grade;
uniform float feather;
uniform float opacity;
uniform bool aerial;
in vec3 toEye;
in vec3 surface;
in vec2 at;
out vec4 color;
void main() {
  vec3 source = texture(image, at).rgb;
  vec3 tone = source * grade.y;
  tone = mix(vec3(0.5), tone, grade.z);
  tone = mix(vec3(dot(tone, vec3(0.2125, 0.7154, 0.0721))), tone, grade.x);
  tone = pow(clamp(tone, 0.0, 1.0), vec3(1.0 / grade.w));
  float facing = dot(normalize(surface), normalize(toEye));
  tone = mix(tone, vec3(0.62, 0.79, 0.92), 0.5 * pow(1.0 - clamp(facing, 0.0, 1.0), 4.0));
  vec2 edge = min(at, 1.0 - at);
  float alpha = opacity * smoothstep(0.0, 0.1, facing);
  if (feather > 0.0) alpha *= smoothstep(0.0, feather, edge.x) * smoothstep(0.0, feather, edge.y);
  // The aerial photos are blank white over parts of Galveston Bay. A blurred
  // sample finds those blocks, edges included, and passes over bright rooftops.
  if (aerial) {
    vec3 area = textureLod(image, at, 5.0).rgb;
    alpha *= 1.0 - max(smoothstep(0.54, 0.64, min(area.r, min(area.g, area.b))),
      smoothstep(0.94, 0.98, min(source.r, min(source.g, source.b))));
  }
  color = vec4(tone * alpha, alpha);
}`;

export function createLandingGlobe(
  mount: HTMLElement, onError: () => void, onReady: () => void,
): LandingGlobe {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false });
  if (!context) throw new Error('WebGL2 is unavailable');
  const gl = context;
  const program = createProgram(gl);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const at = {
    eye: uniform('eye'), turn: uniform('turn'), lens: uniform('lens'),
    grade: uniform('grade'), feather: uniform('feather'), opacity: uniform('opacity'), aerial: uniform('aerial'),
  };
  gl.useProgram(program);
  gl.enable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const requests = new AbortController();
  // Coarse to fine. Slots stay empty until their image is on the GPU.
  const patches: (Patch | undefined)[] = [];
  let current = 0;
  let target = 0;
  let visible = false;
  let frame = 0;
  let lastTime = 0;

  const invalidate = () => {
    if (!frame && visible && !requests.signal.aborted) frame = requestAnimationFrame(draw);
  };

  function resize() {
    const { clientWidth: width, clientHeight: height } = mount;
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / Math.max(1, width * height)));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    // Resizing clears the canvas, so repaint before the browser shows it.
    if (visible && patches[0]) { cancelAnimationFrame(frame); draw(performance.now()); }
  }

  function draw(now: number) {
    frame = 0;
    const elapsed = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
    current = reducedMotion.matches || Math.abs(target - current) < 0.0002
      ? target
      : current + (target - current) * (1 - Math.exp(-elapsed / 0.11));
    lastTime = current === target ? 0 : now;

    const camera = cameraAt(current);
    const tilt = camera.lat - HOUSTON.lat;
    const aspect = canvas.width / canvas.height;
    const lensX = HALF_FIELD * Math.min(1, aspect), lensY = HALF_FIELD / Math.max(1, aspect);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform3f(at.eye, 0, (1 + camera.height) * Math.sin(tilt), (1 + camera.height) * Math.cos(tilt) - 1);
    gl.uniform2f(at.turn, Math.cos(tilt), Math.sin(tilt));
    gl.uniform2f(at.lens, lensX, lensY);

    const reachX = groundAngle(lensX, camera.height), reachY = groundAngle(lensY, camera.height);
    const corner = groundAngle(Math.hypot(lensX, lensY), camera.height);
    let fading = false;
    const arrival = smoothstep(Math.log(2_500_000), Math.log(300_000), Math.log(camera.height * EARTH_RADIUS));
    const shown: { patch: Patch; opacity: number; feather: number }[] = [];
    // Work inward to outward and stop once a finished patch fills the screen.
    for (let index = patches.length - 1; index >= 0; index--) {
      const patch = patches[index];
      if (!patch) continue;
      const [west, south, east, north] = patch.bounds;
      const width = (east - west) * RAD * Math.cos(HOUSTON.lat);
      const spread = 2 * Math.max(reachX, reachY) / width;
      const near = patch.revealAt ? 1 - smoothstep(patch.revealAt * 0.45, patch.revealAt, spread) : 1;
      // Blend a photo's edges widely while they are in view, then use all of it.
      const feather = patch.feather * (patch.revealAt ? 1 + 3 * smoothstep(0.7, 1.4, spread) : 1);
      const age = reducedMotion.matches ? 1 : clamp((now - patch.loadedAt) / FADE_MS);
      if (age < 1) fading = true;
      if (near <= 0) continue;
      shown.push({ patch, opacity: near * age, feather });
      const inset = 1 - 2 * feather;
      const fills = Math.min(east * RAD - HOUSTON.lon, HOUSTON.lon - west * RAD) * Math.cos(HOUSTON.lat) * inset > corner
        && Math.min(north * RAD - camera.lat, camera.lat - south * RAD) * inset > corner;
      if (near * age === 1 && fills) break;
    }
    for (const { patch, opacity, feather } of shown.reverse()) {
      gl.bindTexture(gl.TEXTURE_2D, patch.texture);
      gl.bindVertexArray(patch.mesh.vertices);
      const [saturation, brightness, contrast, gamma] = patch.revealAt ? patch.grade
        : patch.grade.map((value, index) => value + (ARRIVAL_GRADE[index] - value) * arrival);
      gl.uniform4f(at.grade, saturation, brightness, contrast, gamma);
      gl.uniform1i(at.aerial, patch.revealAt ? 1 : 0);
      gl.uniform1f(at.feather, feather);
      gl.uniform1f(at.opacity, opacity);
      gl.drawElements(gl.TRIANGLES, patch.mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    if (current !== target || fading) invalidate();
  }

  function addPatch(slot: number, bounds: Bounds, texture: WebGLTexture, options: {
    grade: Grade; feather?: number; revealAt?: number; mercatorRows?: boolean; segments?: number;
  }) {
    const { grade, feather = 0, revealAt, mercatorRows = false, segments = 48 } = options;
    patches[slot] = {
      bounds, texture, grade, feather, revealAt,
      mesh: createMesh(gl, bounds, segments, mercatorRows),
      loadedAt: slot ? performance.now() : -Infinity,
    };
    invalidate();
  }

  async function fetchImage(url: string) {
    const response = await fetch(url, { signal: requests.signal, priority: 'low' } as RequestInit);
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    // Decode off the main thread.
    return createImageBitmap(await response.blob());
  }

  async function loadImage(url: string) {
    const image = await fetchImage(url);
    requests.signal.throwIfAborted();
    const texture = createTexture(gl, image.width, image.height);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    image.close();
    return texture;
  }

  async function loadTiles(level: number) {
    const { column, row, bounds } = tileBlock(level);
    const images = await Promise.all(Array.from({ length: TILE_SPAN ** 2 }, (_, index) =>
      fetchImage(`${TILE_URL}/${level}/${row + Math.floor(index / TILE_SPAN)}/${column + index % TILE_SPAN}`)));
    requests.signal.throwIfAborted();
    const texture = createTexture(gl, TILE_SPAN * TILE_SIZE, TILE_SPAN * TILE_SIZE);
    images.forEach((image, index) => {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, index % TILE_SPAN * TILE_SIZE, Math.floor(index / TILE_SPAN) * TILE_SIZE,
        gl.RGBA, gl.UNSIGNED_BYTE, image);
      image.close();
    });
    gl.generateMipmap(gl.TEXTURE_2D);
    return { texture, bounds };
  }

  async function load() {
    const map = `${import.meta.env.BASE_URL}map/`;
    const [regional, detail] = HOUSTON_ARCHIVE_LAYERS;
    const addAerial = async (slot: number, url: string, bounds: Bounds) =>
      addPatch(slot, bounds, await loadImage(url), { grade: AERIAL_GRADE, feather: 0.1, revealAt: 4 });

    // Two small images cover the whole trip. A missing one leaves the next coarser in view.
    const preview = addAerial(PREVIEW_SLOT, `${map}houston-preview.webp`, regional.bounds).catch(() => {});
    addPatch(0, WORLD, await loadImage(`${map}earth-natural.webp`), { grade: WORLD_GRADE, segments: 180 });
    onReady();
    await preview;
    await Promise.allSettled([
      ...TILE_LEVELS.map(async (level, index) => {
        const { texture, bounds } = await loadTiles(level);
        addPatch(1 + index, bounds, texture, { grade: REGION_GRADE, feather: 0.12, mercatorRows: true });
      }),
      addAerial(PREVIEW_SLOT + 1, regional.url, regional.bounds),
    ]);
    // Phones can't resolve the sharpest photo.
    if (Math.max(canvas.width, canvas.height) > 1700)
      await addAerial(PREVIEW_SLOT + 2, detail.url, detail.bounds).catch(() => {});
  }

  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); onError(); }, { signal: requests.signal });
  mount.append(canvas);
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();
  load().catch(() => { if (!requests.signal.aborted) onError(); });

  return {
    update(nextDescent, nextVisible) {
      target = clamp(nextDescent);
      // Rejoin the scroll position instead of flying there from an old one.
      if (nextVisible && !visible) current = target;
      visible = nextVisible;
      if (visible) invalidate();
      else { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
    },
    destroy() {
      requests.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/** Angle at the Earth's center between the point below the camera and a view ray. */
function groundAngle(slope: number, height: number) {
  const ray = Math.atan(slope);
  const sine = (1 + height) * Math.sin(ray);
  return sine >= 1 ? Math.PI / 2 : Math.asin(sine) - ray;
}

function createProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The globe shader failed to link');
  return program;
}

function createTexture(gl: WebGL2RenderingContext, width: number, height: number) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

/** Vertices are stored relative to Houston, which keeps 32-bit floats exact at street level. */
function createMesh(gl: WebGL2RenderingContext, bounds: Bounds, segments: number, mercatorRows: boolean) {
  const [west, south, east, north] = bounds.map(degrees => degrees * RAD);
  const top = mercator(north), bottom = mercator(south);
  const sinHouston = Math.sin(HOUSTON.lat), cosHouston = Math.cos(HOUSTON.lat);
  const side = segments + 1;
  const data = new Float32Array(side * side * 8);
  const indices = new Uint16Array(segments * segments * 6);
  let write = 0;
  for (let row = 0; row < side; row++) {
    const v = row / segments;
    const lat = mercatorRows ? latitude(top + (bottom - top) * v) : north + (south - north) * v;
    const sin = Math.sin(lat), cos = Math.cos(lat);
    for (let column = 0; column < side; column++) {
      const u = column / segments;
      const turn = west + (east - west) * u - HOUSTON.lon;
      const x = cos * Math.sin(turn);
      const y = sin * cosHouston - cos * sinHouston * Math.cos(turn);
      const z = sin * sinHouston + cos * cosHouston * Math.cos(turn);
      data.set([x, y, z - 1, x, y, z, u, v], write);
      write += 8;
    }
  }
  write = 0;
  for (let row = 0; row < segments; row++) for (let column = 0; column < segments; column++) {
    const a = row * side + column, b = a + side;
    indices.set([a, b, a + 1, a + 1, b, b + 1], write);
    write += 6;
  }
  const vertices = gl.createVertexArray();
  gl.bindVertexArray(vertices);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  [3, 3, 2].reduce((offset, size, location) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 32, offset);
    return offset + size * 4;
  }, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return { vertices, count: indices.length };
}
