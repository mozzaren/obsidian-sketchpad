import type { StrokeParams, TipShape } from '../utilities/types';
import type { ViewTransform } from './view-transform';

export type TipSettings = Pick<StrokeParams, 'tipShape' | 'tipRotation' | 'tipSquash' | 'tipSkew'>;

// row-major 2x2 matrix: x' = a*x + b*y, y' = c*x + d*y
export type Mat2 = [number, number, number, number];

export interface TipTransform {
	forward: Mat2; // Rotate * Shear * Scale
	inverse: Mat2;
	boundFactor: number; // max |forward * p| over the shape's base points
}

const SQUARE_POINTS: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const TRIANGLE_POINTS: [number, number][] = [[0, -1], [0.8660254, 0.5], [-0.8660254, 0.5]];
const CIRCLE_POINTS: [number, number][] = Array.from({ length: 64 }, (_, i) => {
	const a = (i / 64) * Math.PI * 2;
	return [Math.cos(a), Math.sin(a)] as [number, number];
});

// shared, read-only: callers only read/iterate these
export function tipBasePoints(shape: TipShape): [number, number][] {
	return shape === 'square' ? SQUARE_POINTS : shape === 'triangle' ? TRIANGLE_POINTS : CIRCLE_POINTS;
}

export function applyMat2(m: Mat2, [x, y]: [number, number]): [number, number] {
	return [m[0] * x + m[1] * y, m[2] * x + m[3] * y];
}

export function computeTipTransform(settings: TipSettings): TipTransform {
	const t = Math.min(1, Math.max(-1, settings.tipSquash / 100));
	const sx = t < 0 ? 1 + 0.9 * t : 1;
	const sy = t > 0 ? 1 - 0.9 * t : 1;
	const k = Math.min(3, Math.max(-3, settings.tipSkew / 100));
	const rad = (settings.tipRotation * Math.PI) / 180;
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	// M = R * Shear * Scale, with Shear * Scale = [[sx, k*sy], [0, sy]]
	let forward: Mat2 = [cos * sx, cos * k * sy - sin * sy, sin * sx, sin * k * sy + cos * sy];
	// cap the bounding box at the size value: scale down uniformly if rotation/skew would push it past size in either axis
	let extent = 0;
	let boundFactor = 0;
	for (const p of tipBasePoints(settings.tipShape)) {
		const [x, y] = applyMat2(forward, p);
		extent = Math.max(extent, Math.abs(x), Math.abs(y));
		boundFactor = Math.max(boundFactor, Math.hypot(x, y));
	}
	if (extent > 1) {
		forward = forward.map((v) => v / extent) as Mat2;
		boundFactor /= extent;
	}
	return { forward, inverse: inverseMat2(forward), boundFactor };
}

function mulMat2(a: Mat2, b: Mat2): Mat2 {
	return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3]];
}

function inverseMat2(m: Mat2): Mat2 {
	const det = m[0] * m[3] - m[1] * m[2];
	return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
}

function boundFactorOf(forward: Mat2, shape: TipShape): number {
	let boundFactor = 0;
	for (const p of tipBasePoints(shape)) {
		const [x, y] = applyMat2(forward, p);
		boundFactor = Math.max(boundFactor, Math.hypot(x, y));
	}
	return boundFactor;
}

// Re-express the tip in document space so that, after the view's
// rotation/flip is applied for display, it appears exactly as configured:
// screen = S * (S^-1 * M) = M, where S = Rotate(view) * Flip.
export function compensateTipForView(tip: TipTransform, shape: TipShape, view: Pick<ViewTransform, 'rotation' | 'flipX' | 'flipY'>): TipTransform {
	const rad = (view.rotation * Math.PI) / 180;
	const cos = Math.cos(rad);
	const sin = Math.sin(rad);
	const sx = view.flipX ? -1 : 1;
	const sy = view.flipY ? -1 : 1;
	const s: Mat2 = [cos * sx, -sin * sy, sin * sx, cos * sy];
	const forward = mulMat2(inverseMat2(s), tip.forward);
	return { forward, inverse: mulMat2(tip.inverse, s), boundFactor: boundFactorOf(forward, shape) };
}

// draws the transformed tip outline (bbox-centered) into a canvas; shared by the previews
export function drawTipShape(canvas: HTMLCanvasElement, settings: StrokeParams, padding = 10, fillShape = true): void {
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		return;
	}
	const width = canvas.clientWidth || 84;
	const height = canvas.clientHeight || width;
	canvas.width = width * 2;
	canvas.height = height * 2;
	ctx.setTransform(2, 0, 0, 2, 0, 0);
	const tip = computeTipTransform(settings);
	const points = tipBasePoints(settings.tipShape).map((p) => applyMat2(tip.forward, p));
	// center by bounding-box midpoint (the triangle's bbox center isn't at the tip origin)
	const minX = Math.min(...points.map(([x]) => x));
	const maxX = Math.max(...points.map(([x]) => x));
	const minY = Math.min(...points.map(([, y]) => y));
	const maxY = Math.max(...points.map(([, y]) => y));
	const centerX = (minX + maxX) / 2;
	const centerY = (minY + maxY) / 2;
	const scale = Math.min((width / 2 - padding) / ((maxX - minX) / 2), (height / 2 - padding) / ((maxY - minY) / 2));
	const path = new Path2D();
	points.forEach(([x, y], i) => {
		if (i === 0) {
			path.moveTo(width / 2 + (x - centerX) * scale, height / 2 + (y - centerY) * scale);
		} else {
			path.lineTo(width / 2 + (x - centerX) * scale, height / 2 + (y - centerY) * scale);
		}
	});
	path.closePath();
	if (fillShape) {
		ctx.fillStyle = settings.color;
		ctx.fill(path);
	}
	// 1px black outline on the edge, then 1px white outline outside it (on a path expanded by 1px)
	ctx.strokeStyle = 'black';
	ctx.lineWidth = 2;
	ctx.stroke(path);
	const expanded = new Path2D();
	points.forEach(([x, y], i) => {
		const dx = x - centerX;
		const dy = y - centerY;
		const len = Math.hypot(dx, dy) || 1;
		const px = width / 2 + dx * scale + (dx / len);
		const py = height / 2 + dy * scale + (dy / len);
		if (i === 0) {
			expanded.moveTo(px, py);
		} else {
			expanded.lineTo(px, py);
		}
	});
	expanded.closePath();
	ctx.strokeStyle = 'white';
	ctx.lineWidth = 1;
	ctx.stroke(expanded);
}
