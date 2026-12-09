// Analytic sin/cos Taylor-Green + Kolmogorov streamfunction GLSL shader (#1873).
// Divergence-free base field (vx = dPsi/dy, vy = -dPsi/dx) plus bounded analytic drag-wake impulses.
// Zero Stam grid solver, zero texture lookups, zero external dependencies.

import {MAX_DRAG_IMPULSES, MAX_FLOW_COLUMNS} from './bridge'

export interface FlowLegendItem {
	id: 'speed' | 'eddy' | 'attract' | 'repel'
	label: string
	description: string
}

// Plain-language legend required by #20262 item 2.
export const FLOW_LEGEND_ITEMS: readonly FlowLegendItem[] = [
	{
		id: 'speed',
		label: 'Faster flow lines',
		description: 'Higher task throughput in that column.',
	},
	{
		id: 'eddy',
		label: 'Swirling eddies',
		description: 'Stalled or waiting items building up in that column.',
	},
	{
		id: 'attract',
		label: 'Pulling wake',
		description: 'Visual hint toward a drop slot (actual permission is checked on drop).',
	},
	{
		id: 'repel',
		label: 'Pushing wake',
		description: 'Visual hint away from a restricted drop slot (enforced by board rules).',
	},
]

export const FLOW_REQUIRED_UNIFORMS = [
	'uTime',
	'uActive',
	'uColumnCount',
	'uColumns',
	'uImpulseCount',
	'uImpulsePosVel',
	'uImpulseMeta',
] as const

export const FLOW_VERTEX_SHADER = [
	'varying vec2 vUv;',
	'void main() {',
	'  vUv = uv;',
	'  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
	'}',
].join('\n')

// Uniform layout:
// uColumns[i]       = vec4(xNorm, throughput, stalledRatio, 0.0)
// uImpulsePosVel[i] = vec4(x, y, vx, vy)
// uImpulseMeta[i]   = vec4(kindSign, strength, ageSec, 0.0)  // +1 attract, -1 repel
export const FLOW_FRAGMENT_SHADER = [
	'precision highp float;',
	'varying vec2 vUv;',
	'uniform float uTime;',
	'uniform float uActive;',
	'uniform int uColumnCount;',
	'uniform vec4 uColumns[8];',
	'uniform int uImpulseCount;',
	'uniform vec4 uImpulsePosVel[8];',
	'uniform vec4 uImpulseMeta[8];',
	'const float K_BASE = 6.28318530718;',
	'vec2 analyticFlow(vec2 p, out float curlHint) {',
	'  float meanT = 0.25;',
	'  if (uColumnCount > 0) {',
	'    float sumT = 0.0;',
	'    for (int i = 0; i < 8; i++) {',
	'      if (i >= uColumnCount) break;',
	'      sumT += clamp(uColumns[i].y, 0.0, 1.0);',
	'    }',
	'    meanT = sumT / float(uColumnCount);',
	'  }',
	'  float omega = 0.6 + meanT * 1.4;',
	'  float amp = 0.18 + meanT * 0.42;',
	'  float phaseX = K_BASE * p.x - omega * uTime;',
	'  float phaseY = K_BASE * p.y;',
	'  vec2 vel = vec2(-amp * K_BASE * cos(phaseX) * sin(phaseY), amp * K_BASE * sin(phaseX) * cos(phaseY));',
	'  curlHint = 0.0;',
	'  for (int i = 0; i < 8; i++) {',
	'    if (i >= uColumnCount) break;',
	'    float cx = clamp(uColumns[i].x, 0.0, 1.0);',
	'    float stall = clamp(uColumns[i].z, 0.0, 1.0);',
	'    float dx = p.x - cx;',
	'    float band = exp(-dx * dx * 32.0);',
	'    float k2 = K_BASE * 2.0;',
	'    float eddyAmp = stall * 0.14;',
	'    vel.x += eddyAmp * k2 * sin(k2 * dx) * cos(k2 * p.y + uTime * 0.7);',
	'    vel.y += -eddyAmp * k2 * cos(k2 * dx) * sin(k2 * p.y + uTime * 0.7);',
	'    curlHint += stall * band;',
	'  }',
	'  return vel;',
	'}',
	'void main() {',
	'  if (uActive < 0.5) discard;',
	'  float curlHint = 0.0;',
	'  vec2 vel = analyticFlow(vUv, curlHint);',
	'  float attractHint = 0.0;',
	'  float repelHint = 0.0;',
	'  for (int i = 0; i < 8; i++) {',
	'    if (i >= uImpulseCount) break;',
	'    vec4 pv = uImpulsePosVel[i];',
	'    vec4 meta = uImpulseMeta[i];',
	'    float decay = exp(-max(meta.z, 0.0) / 0.65);',
	'    vec2 delta = pv.xy - vUv;',
	'    float r2 = dot(delta, delta) + 0.004;',
	'    float g = exp(-r2 * 28.0) * meta.y * decay;',
	'    vel += (normalize(delta) * meta.x * 1.4 + pv.zw * 0.8) * g;',
	'    if (meta.x > 0.0) attractHint += g; else repelHint += g;',
	'  }',
	'  float speed = clamp(length(vel) * 0.18, 0.0, 1.0);',
	'  float band = 0.5 + 0.5 * sin((vUv.x * 24.0 + vel.x * 0.45) - uTime * (1.2 + speed * 2.0));',
	'  float line = smoothstep(0.72, 0.96, band);',
	'  vec3 baseCol = mix(vec3(0.06, 0.16, 0.28), vec3(0.12, 0.68, 0.88), speed);',
	'  baseCol = mix(baseCol, vec3(0.92, 0.55, 0.18), clamp(curlHint * 0.75, 0.0, 0.8));',
	'  baseCol = mix(baseCol, vec3(0.18, 0.84, 0.56), clamp(attractHint, 0.0, 0.75));',
	'  baseCol = mix(baseCol, vec3(0.90, 0.24, 0.28), clamp(repelHint, 0.0, 0.85));',
	'  float alpha = clamp(0.14 + line * (0.28 + speed * 0.35), 0.1, 0.82);',
	'  gl_FragColor = vec4(baseCol, alpha);',
	'}',
].join('\n')

export interface FlowShaderContract {
	vertexShader: string
	fragmentShader: string
	maxColumns: number
	maxImpulses: number
	requiredUniforms: readonly string[]
}

export function getFlowShaderContract(): FlowShaderContract {
	return {
		vertexShader: FLOW_VERTEX_SHADER,
		fragmentShader: FLOW_FRAGMENT_SHADER,
		maxColumns: MAX_FLOW_COLUMNS,
		maxImpulses: MAX_DRAG_IMPULSES,
		requiredUniforms: FLOW_REQUIRED_UNIFORMS,
	}
}
