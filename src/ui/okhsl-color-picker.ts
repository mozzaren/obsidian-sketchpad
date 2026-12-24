import { setIcon, setTooltip } from 'obsidian';
import type SketchpadPlugin from '../main';
import { hexToOkhsl, okhslToHex } from '../technical/okhsl';
import type { ToolName } from '../utilities/types';

export interface OkhslColorPickerElements {
	panelEl: HTMLElement;
	swatchEl: HTMLElement;
	lightnessInput: HTMLInputElement;
	saturationInput: HTMLInputElement;
	hueInput: HTMLInputElement;
	lightnessValueEl: HTMLElement;
	saturationValueEl: HTMLElement;
	hueValueEl: HTMLElement;
	swatchGridEl: HTMLElement;

	setColor(hex: string): void;
	refreshSwatches(): void;
	setSwatchesOnly(enabled: boolean): void;
}

interface SliderDef {
	input: HTMLInputElement;
	valueEl: HTMLElement;
	label: string;
}

const RAMP_STOPS = 20; // Number of gradient stops per ramp, maybe put in constants later
const SWATCH_LONG_PRESS_MS = 500;

export function buildOkhslColorPicker(
	container: HTMLElement,
	plugin: SketchpadPlugin,
	getCurrentTool: () => ToolName,
	syncNativeColorInput: (hex: string) => void,
): OkhslColorPickerElements {
	const panelEl = container.createDiv({ cls: 'sketchpad-okhsl-color-picker' });
	const titleEl = panelEl.createDiv({ cls: 'sketchpad-tool-sidebar-title' });
	titleEl.createSpan({ text: 'Color picker', cls: 'sketchpad-okhsl-title-text' });
	const swatchesOnlyButton = titleEl.createEl('button', { cls: 'sketchpad-expand-collapse-button sketchpad-okhsl-swatches-toggle-button' });
	setIcon(swatchesOnlyButton, 'swatch-book');
	const setSwatchesOnly = (enabled: boolean): void => {
		const hasSwatches = plugin.colorSwatchCount > 0;
		const effective = enabled && hasSwatches;
		panelEl.classList.toggle('sketchpad-okhsl-swatches-only', effective);
		swatchesOnlyButton.classList.toggle('is-active', effective);
		swatchesOnlyButton.disabled = !hasSwatches;
		setTooltip(swatchesOnlyButton, hasSwatches ? 'Show swatches only' : 'Enable color swatches in settings');
	};
	swatchesOnlyButton.addEventListener('click', () => {
		const enabled = !panelEl.classList.contains('sketchpad-okhsl-swatches-only');
		setSwatchesOnly(enabled);
		plugin.colorSwatchesOnly = enabled;
		void plugin.saveToolSettings();
		plugin.notifyColorSwatchSettingsChanged();
	});

	const swatchEl = panelEl.createDiv({ cls: 'sketchpad-okhsl-swatch' });
	setSwatch(swatchEl, '#000000');

	const slidersRow = panelEl.createDiv({ cls: 'sketchpad-okhsl-sliders' });
	const swatchGridEl = panelEl.createDiv({ cls: 'sketchpad-okhsl-swatch-grid' });

	// internal OKHSL state (h 0-360, s 0-1, l 0-1).
	let current = { h: 0, s: 0, l: 0 };

	const makeSlider = (label: string, min: number, max: number, step: number): SliderDef => {
		const group = slidersRow.createDiv({ cls: 'sketchpad-okhsl-slider-group' });
		const labelEl = group.createEl('label', { text: label, cls: 'sketchpad-okhsl-slider-label' });
		const input = group.createEl('input', { type: 'range', cls: 'sketchpad-okhsl-slider' });
		input.setAttribute('min', String(min));
		input.setAttribute('max', String(max));
		input.setAttribute('step', String(step));
		const valueEl = group.createSpan({ cls: 'sketchpad-okhsl-value' });
		labelEl.title = label;
		return { input, valueEl, label };
	};

	const lightness = makeSlider('L', 0, 1, 0.01);
	const saturation = makeSlider('S', 0, 1, 0.01);
	const hue = makeSlider('H', 0, 360, 1);

	const readCurrent = (): void => {
		current.l = Number(lightness.input.value);
		current.s = Number(saturation.input.value);
		current.h = Number(hue.input.value);
	};

	const render = (): void => {
		const hex = okhslToHex(current.h, current.s, current.l);
		setSwatch(swatchEl, hex);
		lightness.valueEl.setText(current.l.toFixed(2));
		saturation.valueEl.setText(current.s.toFixed(2));
		hue.valueEl.setText(`${Math.round(current.h)}°`);
		setRamp(lightness.input, rampStops((t) => okhslToHex(current.h, current.s, t)));
		setRamp(saturation.input, rampStops((t) => okhslToHex(current.h, t, current.l)));
		setRamp(hue.input, rampStops((t) => okhslToHex(t * 360, current.s, current.l)));
	};

	const pushToPlugin = (): void => {
		const hex = okhslToHex(current.h, current.s, current.l);
		plugin.toolSettings[getCurrentTool()].color = hex;
		syncNativeColorInput(hex);
	};

	for (const def of [lightness, saturation, hue]) {
		def.input.addEventListener('input', () => {
			readCurrent();
			pushToPlugin();
			render();
		});
		def.input.addEventListener('change', () => void plugin.saveToolSettings());
	}

	const setColor = (hex: string): void => {
		const parsed = hexToOkhsl(hex);
		current = parsed;
		lightness.input.value = String(parsed.l);
		saturation.input.value = String(parsed.s);
		hue.input.value = String(parsed.h);
		render();
	};

	const pendingTimers = new Set<number>();

	const renderSwatches = (): void => {
		for (const id of pendingTimers) window.clearTimeout(id);
		pendingTimers.clear();
		swatchGridEl.empty();
		for (let index = 0; index < plugin.colorSwatchCount; index += 1) {
			const swatchHex = plugin.colorSwatches[index] ?? '#ffffff';
			const cell = swatchGridEl.createDiv({ cls: 'sketchpad-okhsl-swatch-cell' });
			setSwatch(cell, swatchHex);
			cell.title = swatchHex;
			let timer: number | undefined;
			let held = false;
			const cancelTimer = (): void => {
				if (timer === undefined) return;
				window.clearTimeout(timer);
				pendingTimers.delete(timer);
				timer = undefined;
			};
			cell.addEventListener('pointerdown', (event) => {
				if (getCurrentTool() === 'eraser' || (event.pointerType === 'mouse' && event.button !== 0)) return;
				cancelTimer();
				held = false;
				const id = window.setTimeout(() => {
					pendingTimers.delete(id);
					timer = undefined;
					held = true;
					const color = plugin.toolSettings[getCurrentTool()].color;
					plugin.colorSwatches[index] = color;
					setSwatch(cell, color);
					cell.title = color;
					void plugin.saveToolSettings();
					plugin.notifyColorSwatchSettingsChanged();
				}, SWATCH_LONG_PRESS_MS);
				timer = id;
				pendingTimers.add(id);
			});
			cell.addEventListener('pointerup', () => {
				cancelTimer();
				if (held) { held = false; return; }
				if (getCurrentTool() === 'eraser') return;
				const hex = plugin.colorSwatches[index] ?? swatchHex;
				plugin.toolSettings[getCurrentTool()].color = hex;
				syncNativeColorInput(hex);
				setColor(hex);
				void plugin.saveToolSettings();
			});
			for (const type of ['pointerleave', 'pointercancel'] as const) cell.addEventListener(type, cancelTimer);
			cell.addEventListener('contextmenu', (event) => event.preventDefault());
		}
		setSwatchesOnly(plugin.colorSwatchesOnly);
	};
	renderSwatches();

	setColor(plugin.toolSettings[getCurrentTool()].color);

	return {
		panelEl,
		swatchEl,
		lightnessInput: lightness.input,
		saturationInput: saturation.input,
		hueInput: hue.input,
		lightnessValueEl: lightness.valueEl,
		saturationValueEl: saturation.valueEl,
		hueValueEl: hue.valueEl,
		swatchGridEl,
		setColor,
		refreshSwatches: renderSwatches,
		setSwatchesOnly,
	};
}

function setSwatch(swatchEl: HTMLElement, hex: string): void {
	swatchEl.style.setProperty('background-color', hex);
}

function rampStops(sample: (t: number) => string): string {
	const stops: string[] = [];
	for (let i = 0; i < RAMP_STOPS; i++) {
		stops.push(sample(i / (RAMP_STOPS - 1)));
	}
	return `linear-gradient(to top, ${stops.join(', ')})`;
}

function setRamp(input: HTMLInputElement, gradient: string): void {
	input.style.setProperty('--okhsl-track-gradient', gradient);
}

export function syncOkhslColorPicker(elements: OkhslColorPickerElements, hex: string, displayTool: ToolName): void {
	const disabled = displayTool === 'eraser';
	for (const input of [elements.lightnessInput, elements.saturationInput, elements.hueInput]) {
		input.disabled = disabled;
		input.title = disabled ? 'Not used by the eraser' : '';
	}

	if (!disabled) {
		elements.setColor(hex);
	}
}
