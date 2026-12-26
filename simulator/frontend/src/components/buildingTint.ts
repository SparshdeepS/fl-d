import { LayerExtension, type Layer } from '@deck.gl/core'
import type { Device, Texture } from '@luma.gl/core'
import { ACCESS, BLD_DRY, BLD_FLOOD, CUT_OFF_COLOR, type RGBA, type Stop } from '../lib/colors'

export type BuildingMode = 'flood' | 'access'
export const CUT_OFF_VALUE = -1

const WIDTH = 1024
const EASE_MS = 60
const SETTLED = 0.4 // less than one step of either scale

/**
 * One number per building (depth in cm, or response time in tenths of a minute), eased toward the
 * latest values. Only this small texture changes with the storm; the building mesh never does.
 */
export class BuildingTint {
  mode: BuildingMode = 'flood'
  private readonly shown: Float32Array
  private target: Float32Array
  private moving = false
  private stale = true
  private last = 0
  private texture: Texture | null = null
  private layer: Layer | null = null
  private readonly ease: boolean

  constructor(count: number, ease: boolean) {
    // Full rows, so the array can be uploaded as is.
    this.shown = new Float32Array(WIDTH * Math.max(1, Math.ceil(count / WIDTH)))
    this.target = new Float32Array(0)
    this.ease = ease
  }

  show(values: Float32Array, mode: BuildingMode) {
    // The two scales have different units. Never blend from one to the other.
    if (!this.ease || mode !== this.mode) {
      this.shown.fill(0)
      this.shown.set(values)
      this.moving = false
    } else {
      if (!this.moving) this.last = performance.now()
      this.moving = true
    }
    this.target = values
    this.mode = mode
    this.stale = true
    this.redraw()
  }

  attach(layer: Layer) { this.layer = layer }

  /** Advance to the current time and return the texture to draw. */
  update(device: Device): Texture {
    if (this.moving) {
      const now = performance.now()
      const step = 1 - Math.exp(-(now - this.last) / EASE_MS)
      this.last = now
      const { shown, target } = this
      let farthest = 0
      for (let i = 0; i < target.length; i++) {
        const gap = target[i] - shown[i]
        if (gap === 0) continue
        if (shown[i] < 0 || target[i] < 0) { shown[i] = target[i]; continue }
        shown[i] += gap * step
        const left = Math.abs(gap)
        if (left > farthest) farthest = left
      }
      if (farthest < SETTLED) {
        shown.set(target)
        this.moving = false
      }
      this.stale = true
    }
    if (!this.texture || this.texture.device !== device) {
      this.texture?.destroy()
      this.texture = device.createTexture({
        id: 'building-values', format: 'r32float', width: WIDTH, height: this.shown.length / WIDTH,
        sampler: { minFilter: 'nearest', magFilter: 'nearest' },
      })
      this.stale = true
    }
    if (this.stale) this.texture.writeData(this.shown)
    this.stale = false
    if (this.moving) this.redraw()
    return this.texture
  }

  destroy() {
    this.texture?.destroy()
    this.texture = this.layer = null
  }

  private redraw() { this.layer?.getCurrentLayer()?.setNeedsRedraw() }
}

const float = (value: number) => value.toFixed(6)
const vec4 = (color: RGBA) => `vec4(${color.map(channel => float(channel / 255)).join(', ')})`
const stopColor = ([, r, g, b, a = 255]: Stop) => vec4([r, g, b, a])
const ramp = (stops: Stop[]) => [
  `vec4 color = ${stopColor(stops[0])};`,
  ...stops.slice(1).map((stop, i) =>
    `color = mix(color, ${stopColor(stop)}, clamp((v - ${float(stops[i][0])}) / ${float(stop[0] - stops[i][0])}, 0.0, 1.0));`),
].join('\n  ')

const buildingTint = {
  name: 'buildingTint',
  vs: `
uniform highp sampler2D buildingValues;
layout(std140) uniform buildingTintUniforms {
  float access;
} buildingTint;

vec4 buildingTint_flood(float cm) {
  float v = cm / 100.0;
  ${ramp(BLD_FLOOD)}
  // Results are whole centimeters, so the step at 3 cm is only crossed gradually while values move.
  return mix(${vec4(BLD_DRY)}, color, clamp(cm - 2.0, 0.0, 1.0));
}

vec4 buildingTint_access(float tenths) {
  if (tenths < 0.0) return ${vec4(CUT_OFF_COLOR)};
  float v = tenths / 10.0;
  ${ramp(ACCESS)}
  return color;
}

vec4 buildingTint_color(int row) {
  float value = texelFetch(buildingValues, ivec2(row % ${WIDTH}, row / ${WIDTH}), 0).r;
  return buildingTint.access > 0.5 ? buildingTint_access(value) : buildingTint_flood(value);
}
`,
  uniformTypes: { access: 'f32' },
} as const

/** Color each building from its BuildingTint value in the shader, before lighting. */
class BuildingTintExtension extends LayerExtension {
  static extensionName = 'BuildingTintExtension'
  static defaultProps = { tint: { type: 'object', value: null } }

  getShaders() {
    return {
      modules: [buildingTint],
      inject: {
        'vs:#decl': 'float buildingRow;',
        'vs:#main-start': 'buildingRow = rowIndexes;',
        'vs:DECKGL_FILTER_COLOR': `
          vec4 tint = buildingTint_color(int(buildingRow + 0.5));
          color = vec4(
            lighting_getLightColor(tint.rgb, project.cameraPosition, geometry.position.xyz, geometry.normal),
            tint.a * layer.opacity);
        `,
      },
    }
  }

  draw(this: Layer<{ tint: BuildingTint }>) {
    const { tint } = this.props
    tint.attach(this)
    this.setShaderModuleProps({
      buildingTint: { buildingValues: tint.update(this.context.device), access: Number(tint.mode === 'access') },
    })
  }
}

export const BUILDING_TINT = new BuildingTintExtension()
