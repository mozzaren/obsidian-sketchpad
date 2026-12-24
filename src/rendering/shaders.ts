// GLSL ES 3.00 shader sources for the WebGL2 sketch renderer.

export interface ShaderSource {
	vertex: string;
	fragment: string;
}

export const STAMP_SHADER: ShaderSource = {
	vertex: /* glsl */ `#version 300 es
	precision highp float;

	uniform vec2 uCanvasSize;
	uniform mat2 uTransform;

	layout(location = 0) in vec2 aCenter;
	layout(location = 1) in float aRadius;
	layout(location = 2) in float aAlpha;
	layout(location = 3) in float aHardness;
	layout(location = 4) in float aPixel;

	out vec2 vLocalPos;
	out float vAlpha;
	out float vHardness;
	out float vPixel;

	void main() {
		vec2 corners[6] = vec2[6](
			vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0),
			vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(1.0, 1.0)
		);
		vec2 corner = corners[gl_VertexID];
		// hard 1px fallback: snap to the pixel grid and cover exactly one pixel
		vec2 worldPos = aPixel > 0.5
			? vec2(floor(aCenter.x) + 0.5, floor(aCenter.y) + 0.5) + corner * 0.5
			: aCenter + (uTransform * corner) * aRadius;
		gl_Position = vec4(
			(worldPos.x / uCanvasSize.x) * 2.0 - 1.0,
			1.0 - (worldPos.y / uCanvasSize.y) * 2.0,
			0.0,
			1.0
		);
		vLocalPos = corner;
		vAlpha = aAlpha;
		vHardness = aHardness;
		vPixel = aPixel;
	}
	`,
	fragment: /* glsl */ `#version 300 es
	precision highp float;

	in vec2 vLocalPos;
	in float vAlpha;
	in float vHardness;
	in float vPixel;

	uniform int uShape;

	layout(location = 0) out vec4 outColor;

	void main() {
		float coverage = 1.0;
		if (vPixel < 0.5) {
			// vLocalPos is already in shape space: the vertex stage mapped quad corners through the forward transform
			vec2 q = vLocalPos;
			float dist;
			if (uShape == 1) {
				dist = max(abs(q.x), abs(q.y));
			} else if (uShape == 2) {
				// equilateral triangle (circumradius 1, apothem 0.5): normalized half-planes
				dist = max(q.y * 2.0, max(1.7320508 * q.x - q.y, -1.7320508 * q.x - q.y));
			} else {
				dist = length(q);
			}
			float innerEdge = clamp(vHardness, 0.0, 1.0);
			coverage = innerEdge >= 1.0
				? (dist <= 1.0 ? 1.0 : 0.0)
				: 1.0 - smoothstep(innerEdge, 1.0, dist);
			if (coverage <= 0.0) {
				discard;
			}
		}
		outColor = vec4(coverage * vAlpha, 0.0, 0.0, coverage * vAlpha);
	}
	`,
};

export const SEGMENT_SHADER: ShaderSource = {
	vertex: /* glsl */ `#version 300 es
	precision highp float;

	uniform vec2 uCanvasSize;
	uniform float uBoundFactor;

	layout(location = 0) in vec2 aCenterA;
	layout(location = 1) in vec2 aCenterB;
	layout(location = 2) in vec2 aRadii;
	layout(location = 3) in vec2 aAlphas;

	out vec2 vWorldPos;
	flat out vec2 vCenterA;
	flat out vec2 vCenterB;
	flat out vec2 vRadii;
	flat out vec2 vAlphas;

	void main() {
		vec2 corners[6] = vec2[6](
			vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0),
			vec2(0.0, 1.0), vec2(1.0, 0.0), vec2(1.0, 1.0)
		);
		vec2 corner = corners[gl_VertexID];
		vec2 halfA = vec2(aRadii.x * uBoundFactor + 1.0);
		vec2 halfB = vec2(aRadii.y * uBoundFactor + 1.0);
		vec2 lo = min(aCenterA - halfA, aCenterB - halfB);
		vec2 hi = max(aCenterA + halfA, aCenterB + halfB);
		vec2 worldPos = mix(lo, hi, corner);
		gl_Position = vec4(
			(worldPos.x / uCanvasSize.x) * 2.0 - 1.0,
			1.0 - (worldPos.y / uCanvasSize.y) * 2.0,
			0.0,
			1.0
		);
		vWorldPos = worldPos;
		vCenterA = aCenterA;
		vCenterB = aCenterB;
		vRadii = aRadii;
		vAlphas = aAlphas;
	}
	`,
	fragment: /* glsl */ `#version 300 es
	precision highp float;

	in vec2 vWorldPos;
	flat in vec2 vCenterA;
	flat in vec2 vCenterB;
	flat in vec2 vRadii;
	flat in vec2 vAlphas;

	uniform mat2 uInverseTransform;
	uniform int uShape;
	uniform float uHardness;

	layout(location = 0) out vec4 outColor;

	float shapeDist(vec2 p, int shape) {
		if (shape == 1) {
			return max(abs(p.x), abs(p.y));
		}
		if (shape == 2) {
			return max(p.y * 2.0, max(1.7320508 * p.x - p.y, -1.7320508 * p.x - p.y));
		}
		return length(p);
	}

	float segmentDist(float t, vec2 qa, vec2 u, float r0, float dr, int shape) {
		vec2 p = qa + u * t;
		return shapeDist(p, shape) / max(r0 + dr * t, 0.0001);
	}

	void testT(float t, vec2 qa, vec2 u, float r0, float dr, int shape, inout float bestT, inout float bestDist) {
		t = clamp(t, 0.0, 1.0);
		float d = segmentDist(t, qa, u, r0, dr, shape);
		if (d < bestDist) {
			bestDist = d;
			bestT = t;
		}
	}

	void main() {
		vec2 qa = uInverseTransform * (vWorldPos - vCenterA);
		vec2 qb = uInverseTransform * (vWorldPos - vCenterB);
		vec2 u = qb - qa;
		float r0 = max(vRadii.x, 0.0001);
		float dr = vRadii.y - vRadii.x;
		float bestT = 0.0;
		float bestDist = segmentDist(0.0, qa, u, r0, dr, uShape);
		testT(1.0, qa, u, r0, dr, uShape, bestT, bestDist);
		if (uShape == 0) {
			float c0 = dot(qa, u) * r0 - dot(qa, qa) * dr;
			float c1 = dot(u, u) * r0 - dot(qa, u) * dr;
			if (abs(c1) > 1e-6) {
				testT(-c0 / c1, qa, u, r0, dr, uShape, bestT, bestDist);
			}
		} else if (uShape == 1) {
			if (abs(u.x) > 1e-6) testT(-qa.x / u.x, qa, u, r0, dr, uShape, bestT, bestDist);
			if (abs(u.y) > 1e-6) testT(-qa.y / u.y, qa, u, r0, dr, uShape, bestT, bestDist);
			if (abs(u.x - u.y) > 1e-6) testT(-(qa.x - qa.y) / (u.x - u.y), qa, u, r0, dr, uShape, bestT, bestDist);
			if (abs(u.x + u.y) > 1e-6) testT(-(qa.x + qa.y) / (u.x + u.y), qa, u, r0, dr, uShape, bestT, bestDist);
		} else {
			float a1 = 2.0 * qa.y;
			float b1 = 2.0 * u.y;
			float a2 = 1.7320508 * qa.x - qa.y;
			float b2 = 1.7320508 * u.x - u.y;
			float a3 = -1.7320508 * qa.x - qa.y;
			float b3 = -1.7320508 * u.x - u.y;
			if (abs(b1 - b2) > 1e-6) testT(-(a1 - a2) / (b1 - b2), qa, u, r0, dr, uShape, bestT, bestDist);
			if (abs(b1 - b3) > 1e-6) testT(-(a1 - a3) / (b1 - b3), qa, u, r0, dr, uShape, bestT, bestDist);
			if (abs(b2 - b3) > 1e-6) testT(-(a2 - a3) / (b2 - b3), qa, u, r0, dr, uShape, bestT, bestDist);
		}
		float innerEdge = clamp(uHardness, 0.0, 1.0);
		float coverage = innerEdge >= 1.0
			? (bestDist <= 1.0 ? 1.0 : 0.0)
			: 1.0 - smoothstep(innerEdge, 1.0, bestDist);
		if (coverage <= 0.0) {
			discard;
		}
		float alpha = mix(vAlphas.x, vAlphas.y, bestT);
		outColor = vec4(coverage * alpha, 0.0, 0.0, coverage * alpha);
	}
	`,
};

const FULLSCREEN_VERTEX = /* glsl */ `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
	vec2 positions[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
	vec2 pos = positions[gl_VertexID];
	gl_Position = vec4(pos, 0.0, 1.0);
	vUv = vec2((pos.x + 1.0) * 0.5, (pos.y + 1.0) * 0.5);
}
`;

export const STROKE_BUILD_SHADER: ShaderSource = {
	vertex: FULLSCREEN_VERTEX,
	fragment: /* glsl */ `#version 300 es
	precision highp float;
	precision highp int;

	in vec2 vUv;

	uniform vec3 uColor;
	uniform int uMode;
	uniform sampler2D uMaskTex;
	uniform sampler2D uBaselineTex;

	layout(location = 0) out vec4 outColor;

	void main() {
		float coverage = texture(uMaskTex, vUv).r;
		if (uMode == 1) {
			vec4 baseline = texture(uBaselineTex, vUv);
			if (baseline.a > coverage) {
				outColor = baseline;
				return;
			}
		}
		outColor = vec4(uColor, coverage);
	}
	`,
};

export const STROKE_COMPOSITE_SHADER: ShaderSource = {
	vertex: FULLSCREEN_VERTEX,
	fragment: /* glsl */ `#version 300 es
	precision highp float;
	precision highp int;

	in vec2 vUv;

	uniform int uMode;
	uniform sampler2D uStrokeTex;
	uniform sampler2D uBaseTex;

	layout(location = 0) out vec4 outColor;

	void main() {
		vec4 src = texture(uStrokeTex, vUv);
		if (src.a <= 0.0) {
			discard;
		}
		vec4 dst = texture(uBaseTex, vUv);
		if (uMode == 1) {
			outColor = vec4(dst.rgb, dst.a * (1.0 - src.a));
			return;
		}
		if (uMode == 2) {
			outColor = src;
			return;
		}
		float outA = src.a + dst.a * (1.0 - src.a);
		vec3 outRgb = vec3(0.0);
		if (outA > 0.0001) {
			outRgb = (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / outA;
		}
		outColor = vec4(outRgb, outA);
	}
	`,
};

export const LAYER_COMPOSITE_SHADER: ShaderSource = {
	vertex: FULLSCREEN_VERTEX,
	fragment: /* glsl */ `#version 300 es
	precision highp float;
	precision highp int;

	in vec2 vUv;

	uniform float uOpacity;
	uniform int uBlendMode;
	uniform sampler2D uSrcTex;
	uniform sampler2D uDstTex;

	layout(location = 0) out vec4 outColor;

	void main() {
		vec4 src = texture(uSrcTex, vUv);
		vec4 dst = texture(uDstTex, vUv);
		float srcA = src.a * uOpacity;
		if (srcA <= 0.0) {
			outColor = dst;
			return;
		}
		vec3 srcRgb = src.rgb;
		if (uBlendMode == 1) {
			// multiply against the backdrop where the backdrop has coverage
			srcRgb = mix(src.rgb, src.rgb * dst.rgb, dst.a);
		}
		float outA = srcA + dst.a * (1.0 - srcA);
		vec3 outRgb = vec3(0.0);
		if (outA > 0.0001) {
			outRgb = (srcRgb * srcA + dst.rgb * dst.a * (1.0 - srcA)) / outA;
		}
		outColor = vec4(outRgb, outA);
	}
	`,
};

export const STROKE_PREVIEW_SHADER: ShaderSource = {
	vertex: FULLSCREEN_VERTEX,
	fragment: /* glsl */ `#version 300 es
	precision highp float;
	precision highp int;

	in vec2 vUv;

	uniform float uOpacity;
	uniform int uBlendMode;
	uniform sampler2D uBelowTex;
	uniform sampler2D uStrokeTex;
	uniform sampler2D uAboveTex;

	layout(location = 0) out vec4 outColor;

	void main() {
		vec4 stroke = texture(uStrokeTex, vUv);
		vec4 below = texture(uBelowTex, vUv);
		vec4 above = texture(uAboveTex, vUv);

		// mid = stroke over below, with the layer's opacity/blend mode
		float srcA = stroke.a * uOpacity;
		vec3 srcRgb = stroke.rgb;
		if (uBlendMode == 1) {
			srcRgb = mix(stroke.rgb, stroke.rgb * below.rgb, below.a);
		}
		float midA;
		vec3 midRgb;
		if (srcA <= 0.0) {
			midA = below.a;
			midRgb = below.rgb;
		} else {
			midA = srcA + below.a * (1.0 - srcA);
			midRgb = midA > 0.0001 ? (srcRgb * srcA + below.rgb * below.a * (1.0 - srcA)) / midA : vec3(0.0);
		}

		float outA;
		vec3 outRgb;
		float aboveA = above.a;
		if (aboveA <= 0.0) {
			outA = midA;
			outRgb = midRgb;
		} else {
			outA = aboveA + midA * (1.0 - aboveA);
			outRgb = outA > 0.0001 ? (above.rgb * aboveA + midRgb * midA * (1.0 - aboveA)) / outA : vec3(0.0);
		}
		// this pass writes the presentation texture, and the canvas presents
		// opaquely (alpha: false + desynchronized), so flatten whatever is
		// still transparent over white instead of letting it darken to black
		outRgb = mix(vec3(1.0), outRgb, outA);
		outColor = vec4(outRgb, 1.0);
	}
	`,
};

export const SELECTION_EXTRACT_SHADER: ShaderSource = {
	vertex: FULLSCREEN_VERTEX,
	fragment: /* glsl */ `#version 300 es
	precision highp float;

	in vec2 vUv;

	uniform sampler2D uSourceTex;
	uniform sampler2D uMaskTex;

	layout(location = 0) out vec4 outColor;

	void main() {
		float coverage = texture(uMaskTex, vUv).a;
		if (coverage <= 0.0) {
			discard;
		}
		vec4 src = texture(uSourceTex, vUv);
		float outA = src.a * coverage;
		outColor = vec4(src.rgb * outA, outA);
	}
	`,
};

export const SELECTION_QUAD_SHADER: ShaderSource = {
	vertex: /* glsl */ `#version 300 es
	precision highp float;

	uniform vec2 uCanvasSize;
	uniform vec2 uSelectionCenter;
	uniform vec2 uTranslate;
	uniform float uRotation;
	uniform vec2 uScale;

	out vec2 vUv;

	void main() {
		vec2 corners[6] = vec2[6](
			vec2(0.0, 0.0), vec2(uCanvasSize.x, 0.0), vec2(0.0, uCanvasSize.y),
			vec2(0.0, uCanvasSize.y), vec2(uCanvasSize.x, 0.0), vec2(uCanvasSize.x, uCanvasSize.y)
		);
		vec2 original = corners[gl_VertexID];
		vec2 centered = original - uSelectionCenter;
		vec2 scaled = centered * uScale;
		float sine = sin(uRotation);
		float cosine = cos(uRotation);
		vec2 rotated = vec2(
			scaled.x * cosine - scaled.y * sine,
			scaled.x * sine + scaled.y * cosine
		);
		vec2 transformed = rotated + uSelectionCenter + uTranslate;
		gl_Position = vec4(
			(transformed.x / uCanvasSize.x) * 2.0 - 1.0,
			1.0 - (transformed.y / uCanvasSize.y) * 2.0,
			0.0,
			1.0
		);
		vUv = vec2(original.x / uCanvasSize.x, 1.0 - (original.y / uCanvasSize.y));
	}
	`,
	fragment: /* glsl */ `#version 300 es
	precision highp float;

	in vec2 vUv;

	uniform sampler2D uSelectionTex;
	uniform sampler2D uDstTex;
	uniform vec2 uCanvasSize;
	uniform vec2 uImageOrigin;
	uniform vec2 uImageSize;
	uniform float uImagePlacement;

	layout(location = 0) out vec4 outColor;

	void main() {
		vec4 srcPremultiplied;
		if (uImagePlacement > 0.5) {
			// vUv is doc-space with a flipped Y; recover top-origin doc pixels
			vec2 docPos = vec2(vUv.x * uCanvasSize.x, (1.0 - vUv.y) * uCanvasSize.y);
			vec2 imgUv = vec2(
				(docPos.x - uImageOrigin.x) / uImageSize.x,
				1.0 - (docPos.y - uImageOrigin.y) / uImageSize.y
			);
			if (imgUv.x < 0.0 || imgUv.y < 0.0 || imgUv.x > 1.0 || imgUv.y > 1.0) {
				outColor = texture(uDstTex, gl_FragCoord.xy / uCanvasSize);
				return;
			}
			srcPremultiplied = texture(uSelectionTex, imgUv);
		} else {
			srcPremultiplied = texture(uSelectionTex, vUv);
		}
		vec2 dstUv = gl_FragCoord.xy / uCanvasSize;
		vec4 dst = texture(uDstTex, dstUv);
		if (srcPremultiplied.a <= 0.0) {
			outColor = dst;
			return;
		}
		vec3 srcRgb = srcPremultiplied.rgb / srcPremultiplied.a;
		float srcA = srcPremultiplied.a;
		float outA = srcA + dst.a * (1.0 - srcA);
		vec3 outRgb = outA > 0.0001
			? (srcRgb * srcA + dst.rgb * dst.a * (1.0 - srcA)) / outA
			: vec3(0.0);
		outColor = vec4(outRgb, outA);
	}
	`,
};

export const BLIT_SHADER: ShaderSource = {
	vertex: FULLSCREEN_VERTEX,
	fragment: /* glsl */ `#version 300 es
	precision highp float;

	in vec2 vUv;

	uniform sampler2D uSourceTex;

	layout(location = 0) out vec4 outColor;

	void main() {
		outColor = texture(uSourceTex, vUv);
	}
	`,
};
