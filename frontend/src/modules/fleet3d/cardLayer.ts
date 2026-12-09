// Three.js 3D card meshes and column drop-well overlays (#1902 / #1873 PR 2).
// Zero external deps; all labels drawn locally on 2D canvases; status shown in text + border, never colour alone.

import {
	BoxGeometry, CanvasTexture, Group, Matrix4, Mesh, MeshBasicMaterial,
	PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Object3D, type Scene,
} from 'three'
import type {FaceId, SnapshotCard} from './bridge'
import {FACE_NORMALS} from './cubeNav'
import {
	canDropCard,
	CARD_LIFT_OFFSET,
	FACE_TANGENTS,
	faceUVToCubePos,
	layoutCardsOnFace,
	type CardSlot,
} from './cardLayout'
import type {SceneLayer} from './scene'

export interface CardLayerState {
	face: FaceId
	cards: readonly SnapshotCard[]
	columns: readonly string[]
	pickedId: number | null
	dragUV: {u: number, v: number} | null
	hoverColumn: string | null
}

export interface CardLayer extends SceneLayer {
	readonly group: Group
	readonly cardMeshCount: number
}

function faceQuaternion(face: FaceId): Quaternion {
	const n = FACE_NORMALS[face]
	const [tu, tv] = FACE_TANGENTS[face]
	const m = new Matrix4().makeBasis(
		new Vector3(tu[0], tu[1], tu[2]),
		new Vector3(tv[0], tv[1], tv[2]),
		new Vector3(n[0], n[1], n[2]),
	)
	return new Quaternion().setFromRotationMatrix(m)
}

function makeCanvasTexture(
	lines: readonly string[],
	bg: string,
	border: string,
	text: string,
): CanvasTexture | null {
	if (typeof document === 'undefined') return null
	const c = document.createElement('canvas')
	c.width = 256
	c.height = 128
	const g = c.getContext('2d')
	if (!g) return null
	g.fillStyle = bg
	g.fillRect(0, 0, c.width, c.height)
	g.strokeStyle = border
	g.lineWidth = 8
	g.strokeRect(4, 4, c.width - 8, c.height - 8)
	g.fillStyle = text
	g.textAlign = 'center'
	g.textBaseline = 'middle'
	lines.forEach((line, idx) => {
		g.font = idx === 0 ? '700 32px system-ui, sans-serif' : '500 22px system-ui, sans-serif'
		const y = lines.length === 1 ? 64 : 44 + idx * 38
		g.fillText(line, 128, y)
	})
	const t = new CanvasTexture(c)
	t.colorSpace = SRGBColorSpace
	return t
}

export function createCardLayer(
	_scene: Scene,
	cube: Object3D,
	getState: () => CardLayerState,
): CardLayer {
	const group = new Group()
	group.name = 'fleet3d-card-layer'
	cube.add(group)

	const disposables: Array<{dispose: () => void}> = []
	const cardMeshes = new Map<number, Mesh>()
	let lastSignature = ''

	function clearChildren(): void {
		while (group.children.length > 0) {
			group.remove(group.children[0])
		}
		for (const d of disposables) d.dispose()
		disposables.length = 0
		cardMeshes.clear()
	}

	function stateSignature(s: CardLayerState): string {
		const cardPart = s.cards.map(c => `${c.id}:${c.project}:${c.column}`).join(',')
		return `${s.face}|${s.pickedId ?? ''}|${s.hoverColumn ?? ''}|${s.columns.join(',')}|${cardPart}`
	}

	function rebuild(s: CardLayerState, slots: readonly CardSlot[]): void {
		clearChildren()
		const faceQ = faceQuaternion(s.face)
		const pickedCard = s.pickedId !== null ? s.cards.find(c => c.id === s.pickedId) : undefined
		const colCount = Math.max(1, s.columns.length)
		const colW = (1 / colCount) * 2

		// Column drop-well strips (local canvas headers + explicit text badge during hover).
		s.columns.forEach((col, i) => {
			const hovered = s.pickedId !== null && s.hoverColumn === col
			const valid = hovered && canDropCard(pickedCard, col, s.columns)
			const badge = hovered ? (valid ? 'DROP HERE' : 'CURRENT') : col.toUpperCase()
			const bg = hovered ? (valid ? '#064e3b' : '#451a03') : '#0f172a'
			const border = hovered ? (valid ? '#34d399' : '#f59e0b') : '#334155'
			const tex = makeCanvasTexture([col.toUpperCase(), hovered ? badge : ''], bg, border, '#e2e8f0')
			const wellGeo = new PlaneGeometry(colW - 0.06, 1.84)
			const wellMat = new MeshBasicMaterial({
				color: tex ? 0xffffff : (valid ? 0x065f46 : 0x1e293b),
				map: tex ?? undefined,
				transparent: true,
				opacity: hovered ? 0.42 : 0.18,
				depthWrite: false,
			})
			disposables.push(wellGeo, wellMat)
			if (tex) disposables.push(tex)
			const well = new Mesh(wellGeo, wellMat)
			well.name = `fleet3d-well-${col}`
			const p = faceUVToCubePos(s.face, (i + 0.5) / colCount, 0.5, 0.015)
			well.position.set(p[0], p[1], p[2])
			well.quaternion.copy(faceQ)
			group.add(well)
		})

		// 3D card slabs (ID + column label only; zero PII/titles).
		for (const slot of slots) {
			const lines = slot.picked ? [`#${slot.card.id}`, `${slot.card.column} [PICKED]`] : [`#${slot.card.id}`, slot.card.column]
			const bg = slot.picked ? '#1e3a8a' : '#1e293b'
			const border = slot.picked ? '#38bdf8' : '#64748b'
			const tex = makeCanvasTexture(lines, bg, border, '#f8fafc')
			const geo = new BoxGeometry(slot.width * 2, slot.height * 2, 0.03)
			const mat = new MeshBasicMaterial({
				color: tex ? 0xffffff : (slot.picked ? 0x1d4ed8 : 0x334155),
				map: tex ?? undefined,
			})
			disposables.push(geo, mat)
			if (tex) disposables.push(tex)
			const mesh = new Mesh(geo, mat)
			mesh.name = `fleet3d-card-${slot.card.id}`
			const p = faceUVToCubePos(s.face, slot.u, slot.v, slot.offset)
			mesh.position.set(p[0], p[1], p[2])
			mesh.quaternion.copy(faceQ)
			group.add(mesh)
			cardMeshes.set(slot.card.id, mesh)
		}
	}

	function update(): void {
		const s = getState()
		const slots = layoutCardsOnFace(s.cards, s.columns, s.pickedId, s.dragUV)
		const sig = stateSignature(s)
		if (sig !== lastSignature) {
			lastSignature = sig
			rebuild(s, slots)
			return
		}
		// Fast path while dragging a picked card: update position in-place without rebuilding meshes.
		if (s.pickedId !== null && s.dragUV) {
			const mesh = cardMeshes.get(s.pickedId)
			if (mesh) {
				const p = faceUVToCubePos(s.face, s.dragUV.u, s.dragUV.v, CARD_LIFT_OFFSET)
				mesh.position.set(p[0], p[1], p[2])
			}
		}
	}

	update()

	return {
		group,
		get cardMeshCount() {
			return cardMeshes.size
		},
		update,
		dispose(): void {
			clearChildren()
			cube.remove(group)
		},
	}
}
