import { clampPressureCurve, clonePressureCurve, DEFAULT_PRESSURE_CURVE } from '../technical/pressure-curve';
import type { StrokeParams, ToolName, ToolPreset } from './types';

export type ToolSettings = StrokeParams;

export type ToolSettingsMap = Record<ToolName, ToolSettings>;

export const DEFAULT_TOOL_SETTINGS: ToolSettingsMap = {
	pencil: {
		size: 3,
		opacity: 80,
		color: '#222222',
		blendMode: 'normal',
		hardness: 100,
		tipShape: 'circle',
		tipRotation: 34,
		tipSquash: -35,
		tipSkew: 0,
		tipSpacing: 15,
		spacingEnabled: true,
		minimumSize: false,
		pressureSize: false,
		pressureOpacity: false,
		pressureSizeCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
		pressureOpacityCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
	},
	pen: {
		size: 3,
		opacity: 100,
		color: '#000000',
		blendMode: 'normal',
		hardness: 100,
		tipShape: 'square',
		tipRotation: 10,
		tipSquash: -18,
		tipSkew: -44,
		tipSpacing: 6,
		spacingEnabled: false,
		minimumSize: false,
		pressureSize: false,
		pressureOpacity: false,
		pressureSizeCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
		pressureOpacityCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
	},
	brush: {
		size: 10,
		opacity: 100,
		color: '#3d6bff',
		blendMode: 'normal',
		hardness: 70,
		tipShape: 'circle',
		tipRotation: 0,
		tipSquash: 0,
		tipSkew: 0,
		tipSpacing: 15,
		spacingEnabled: true,
		minimumSize: false,
		pressureSize: false,
		pressureOpacity: false,
		pressureSizeCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
		pressureOpacityCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
	},
	eraser: {
		size: 6,
		opacity: 100,
		color: '#ffffff',
		blendMode: 'normal',
		hardness: 100,
		tipShape: 'circle',
		tipRotation: 0,
		tipSquash: 0,
		tipSkew: 0,
		tipSpacing: 15,
		spacingEnabled: true,
		minimumSize: false,
		pressureSize: false,
		pressureOpacity: false,
		pressureSizeCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
		pressureOpacityCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
	},
	marker: {
		size: 20,
		opacity: 70,
		color: '#55c2fe',
		blendMode: 'normal',
		hardness: 100,
		tipShape: 'square',
		tipRotation: -20,
		tipSquash: 26,
		tipSkew: -19,
		tipSpacing: 3,
		spacingEnabled: true,
		minimumSize: false,
		pressureSize: false,
		pressureOpacity: false,
		pressureSizeCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
		pressureOpacityCurve: clonePressureCurve(DEFAULT_PRESSURE_CURVE),
	},
};

const clampRange = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

// validate a preset's saved subset; fields that are absent or invalid are omitted
export function sanitizePartialToolSettings(raw: unknown): Partial<ToolSettings> {
	if (!raw || typeof raw !== 'object') {
		return {};
	}
	const s = raw as Partial<ToolSettings>;
	const out: Partial<ToolSettings> = {};
	if (typeof s.size === 'number') out.size = clampRange(s.size, 1, 200);
	if (typeof s.opacity === 'number') out.opacity = clampRange(s.opacity, 0, 100);
	if (typeof s.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color)) out.color = s.color;
	if (s.blendMode === 'normal' || s.blendMode === 'replace-alpha' || s.blendMode === 'compare-density') out.blendMode = s.blendMode;
	if (typeof s.hardness === 'number') out.hardness = clampRange(s.hardness, 0, 100);
	if (s.tipShape === 'circle' || s.tipShape === 'square' || s.tipShape === 'triangle') out.tipShape = s.tipShape;
	if (typeof s.tipRotation === 'number') out.tipRotation = clampRange(s.tipRotation, -180, 180);
	if (typeof s.tipSquash === 'number') out.tipSquash = clampRange(s.tipSquash, -100, 100);
	if (typeof s.tipSkew === 'number') out.tipSkew = clampRange(s.tipSkew, -300, 300);
	if (typeof s.tipSpacing === 'number') out.tipSpacing = clampRange(s.tipSpacing, 1, 200);
	if (typeof s.spacingEnabled === 'boolean') out.spacingEnabled = s.spacingEnabled;
	if (typeof s.pressureSize === 'boolean') out.pressureSize = s.pressureSize;
	if (typeof s.pressureOpacity === 'boolean') out.pressureOpacity = s.pressureOpacity;
	if (typeof s.minimumSize === 'boolean') out.minimumSize = s.minimumSize;
	if (s.pressureSizeCurve) out.pressureSizeCurve = clampPressureCurve(s.pressureSizeCurve);
	if (s.pressureOpacityCurve) out.pressureOpacityCurve = clampPressureCurve(s.pressureOpacityCurve);
	return out;
}

export function clonePresetSettings(settings: Partial<ToolSettings>): Partial<ToolSettings> {
	const out = { ...settings };
	if (settings.pressureSizeCurve) out.pressureSizeCurve = clonePressureCurve(settings.pressureSizeCurve);
	if (settings.pressureOpacityCurve) out.pressureOpacityCurve = clonePressureCurve(settings.pressureOpacityCurve);
	return out;
}

export function sanitizeToolPresets(raw: unknown): ToolPreset[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	const seenIds = new Set<string>();
	const seenNames = new Set<string>();
	const result: ToolPreset[] = [];
	for (const entry of raw) {
		if (!entry || typeof entry !== 'object') {
			continue;
		}
		const p = entry as Partial<ToolPreset>;
		const name = typeof p.name === 'string' ? p.name.trim().slice(0, 100) : '';
		if (typeof p.id !== 'string' || !p.id || !name || seenIds.has(p.id) || seenNames.has(name.toLowerCase())) {
			continue;
		}
		seenIds.add(p.id);
		seenNames.add(name.toLowerCase());
		result.push({ id: p.id, name, settings: sanitizePartialToolSettings(p.settings) });
	}
	return result;
}

// retrieve tool settings from saved data
export function cloneToolSettings(saved?: Partial<Record<ToolName, Partial<ToolSettings>>>): ToolSettingsMap {
	const result = {} as ToolSettingsMap;
	for (const tool of Object.keys(DEFAULT_TOOL_SETTINGS) as ToolName[]) {
		const defaults = DEFAULT_TOOL_SETTINGS[tool];
		const override = saved?.[tool];
		const sizeCurveOverride = override?.pressureSizeCurve;
		const opacityCurveOverride = override?.pressureOpacityCurve;
		result[tool] = {
			size: typeof override?.size === 'number' ? override.size : defaults.size,
			opacity: typeof override?.opacity === 'number' ? override.opacity : defaults.opacity,
			color: typeof override?.color === 'string' ? override.color : defaults.color,
			blendMode: override?.blendMode ?? defaults.blendMode,
			hardness: typeof override?.hardness === 'number' ? override.hardness : defaults.hardness,
			tipShape: override?.tipShape === 'circle' || override?.tipShape === 'square' || override?.tipShape === 'triangle' ? override.tipShape : defaults.tipShape,
			tipRotation: typeof override?.tipRotation === 'number' ? Math.min(180, Math.max(-180, override.tipRotation)) : defaults.tipRotation,
			tipSquash: typeof override?.tipSquash === 'number' ? Math.min(100, Math.max(-100, override.tipSquash)) : defaults.tipSquash,
			tipSkew: typeof override?.tipSkew === 'number' ? Math.min(300, Math.max(-300, override.tipSkew)) : defaults.tipSkew,
			tipSpacing: typeof override?.tipSpacing === 'number' ? Math.min(200, Math.max(1, override.tipSpacing)) : defaults.tipSpacing,
			spacingEnabled: typeof override?.spacingEnabled === 'boolean' ? override.spacingEnabled : defaults.spacingEnabled,
			pressureSize: typeof override?.pressureSize === 'boolean' ? override.pressureSize : defaults.pressureSize,
			pressureOpacity: typeof override?.pressureOpacity === 'boolean' ? override.pressureOpacity : defaults.pressureOpacity,
			minimumSize: typeof override?.minimumSize === 'boolean' ? override.minimumSize : defaults.minimumSize,
			pressureSizeCurve: clampPressureCurve(sizeCurveOverride ?? defaults.pressureSizeCurve),
			pressureOpacityCurve: clampPressureCurve(opacityCurveOverride ?? defaults.pressureOpacityCurve),
		};
	}
	return result;
}

