import { Menu, setTooltip, setIcon } from 'obsidian';
import type SketchpadPlugin from '../main';
import { clonePressureCurve, DEFAULT_PRESSURE_CURVE, type PressureCurve } from '../technical/pressure-curve';
import { TOOL_TIP_MAX_SIZE } from '../utilities/constants';
import { clonePresetSettings, type ToolSettings } from '../utilities/tool-settings';
import type { ToolName, ToolPreset, TipShape } from '../utilities/types';
import { ToolPresetModal } from '../modals/tool-preset-modal';
import { ConfirmModal, type ConfirmChoice } from '../modals/confirm-modal';
import { RenamePresetModal } from '../modals/rename-preset-modal';
import { drawTipShape } from '../technical/tip-shape';
import { buildPressureCurveEditor, type PressureCurveEditor } from './pressure-curve-editor';
import { buildOkhslColorPicker, syncOkhslColorPicker, type OkhslColorPickerElements } from './okhsl-color-picker';
import { wirePanelDrag } from './panel-drag';

export interface ToolSettingsSidebarElements {
	sizeInput: HTMLInputElement;
	sizeValueEl: HTMLElement;
	opacityInput: HTMLInputElement;
	opacityValueEl: HTMLElement;
	hardnessInput: HTMLInputElement;
	hardnessValueEl: HTMLElement;
	tipSpacingInput: HTMLInputElement;
	tipSpacingValueEl: HTMLElement;
	spacingEnabledInput: HTMLInputElement;
	colorInput: HTMLInputElement;
	blendModeInput: HTMLSelectElement;
	pressureSizeInput: HTMLInputElement;
	pressureOpacityInput: HTMLInputElement;
	minimumSizeInput: HTMLInputElement;
	pressureSizeCurveEditor: PressureCurveEditor;
	pressureOpacityCurveEditor: PressureCurveEditor;
	pressureSizeCurveResetButton: HTMLButtonElement;
	pressureOpacityCurveResetButton: HTMLButtonElement;
	pressureReadoutEl: HTMLElement;
	okhslPicker: OkhslColorPickerElements;
	tipShapeInput: HTMLSelectElement;
	tipRotation: { input: HTMLInputElement; valueEl: HTMLElement; syncLabel: () => void };
	tipSquash: { input: HTMLInputElement; valueEl: HTMLElement; syncLabel: () => void };
	tipSkew: { input: HTMLInputElement; valueEl: HTMLElement; syncLabel: () => void };
	redrawTipPreview: (settings: ToolSettings) => void;
	refreshPresets: () => void;
}

export function buildToolSettingsSidebar(
	container: HTMLElement,
	plugin: SketchpadPlugin,
	getCurrentTool: () => ToolName,
	onSizeChange?: () => void,
): ToolSettingsSidebarElements {
	container.empty();

	const verticalControls = container.createDiv({ cls: 'sketchpad-vertical-toolbar' });

	let okhslPicker: OkhslColorPickerElements | undefined;
	// assigned once the tip preview exists below; color inputs created earlier call through this
	let redrawTipPreview: (settings?: ToolSettings) => void = () => {};
	let sidebarElements: ToolSettingsSidebarElements | undefined;

	const colorInput = verticalControls.createEl('input', { cls: 'sketchpad-color-picker' });
	colorInput.setAttribute('type', 'color');
	setTooltip(colorInput, 'Tool color');
	colorInput.addEventListener('input', () => {
		plugin.toolSettings[getCurrentTool()].color = colorInput.value;
		okhslPicker?.setColor(colorInput.value);
		redrawTipPreview();
	});
	colorInput.addEventListener('change', () => void plugin.saveToolSettings());

		const sizeValueEl = verticalControls.createSpan({ cls: 'sketchpad-tool-setting-value' });
	sizeValueEl.classList.add('sketchpad-vertical-toolbar-label');
	setTooltip(sizeValueEl, 'Tool size');
	const sizeInput = verticalControls.createEl('input');
	sizeInput.setAttribute('type', 'range');
	sizeInput.classList.add('sketchpad-vertical-slider');
	sizeInput.setAttribute('min', '0');
	sizeInput.setAttribute('max', '100');

	const initialSize = sliderToSize(Number(sizeInput.value));
	sizeValueEl.setText(`${Math.round(initialSize)}px`);
	sizeInput.addEventListener('input', () => {
		const size = sliderToSize(Number(sizeInput.value));
		plugin.toolSettings[getCurrentTool()].size = size;
		sizeValueEl.setText(`${Math.round(size)}px`);
		onSizeChange?.();
	});
	sizeInput.addEventListener('change', () => void plugin.saveToolSettings());

		const opacityValueEl = verticalControls.createSpan({ cls: 'sketchpad-tool-setting-value' });
	opacityValueEl.classList.add('sketchpad-vertical-toolbar-label');
	setTooltip(opacityValueEl, 'Tool opacity');
	const opacityInput = verticalControls.createEl('input');
	opacityInput.classList.add('sketchpad-vertical-slider');
	opacityInput.setAttribute('type', 'range');
	opacityInput.setAttribute('min', '1');
	opacityInput.setAttribute('max', '100');

	opacityValueEl.setText(`${opacityInput.value}%`);
	opacityInput.addEventListener('input', () => {
		plugin.toolSettings[getCurrentTool()].opacity = Number(opacityInput.value);
		opacityValueEl.setText(`${opacityInput.value}%`);
	});
	opacityInput.addEventListener('change', () => void plugin.saveToolSettings());

	// OKHSL color picker panel 
	okhslPicker = buildOkhslColorPicker(container, plugin, getCurrentTool, (hex) => {
		colorInput.value = hex;
		redrawTipPreview();
	});

	// Tool presets panel (between color picker and tool settings)
	const presetsPanelEl = container.createDiv({ cls: 'sketchpad-presets-panel' });
	presetsPanelEl.createDiv({ text: 'Tool presets', cls: 'sketchpad-tool-sidebar-title' });
	const presetsListEl = presetsPanelEl.createDiv({ cls: 'sketchpad-presets-list' });

	function buildPresetSettings(s: ToolSettings, groups: ReadonlySet<string>): Partial<ToolSettings> {
		const out: Partial<ToolSettings> = {};
		if (groups.has('color')) out.color = s.color;
		if (groups.has('size')) out.size = s.size;
		if (groups.has('opacity')) out.opacity = s.opacity;
		if (groups.has('blendMode')) out.blendMode = s.blendMode;
		if (groups.has('hardness')) out.hardness = s.hardness;
		if (groups.has('spacing')) {
			out.tipSpacing = s.tipSpacing;
			out.spacingEnabled = s.spacingEnabled;
		}
		if (groups.has('tipShape')) {
			out.tipShape = s.tipShape;
			out.tipRotation = s.tipRotation;
			out.tipSquash = s.tipSquash;
			out.tipSkew = s.tipSkew;
		}
		if (groups.has('pressureSize')) {
			out.pressureSize = s.pressureSize;
			out.pressureSizeCurve = clonePressureCurve(s.pressureSizeCurve);
			out.minimumSize = s.minimumSize;
		}
		if (groups.has('pressureOpacity')) {
			out.pressureOpacity = s.pressureOpacity;
			out.pressureOpacityCurve = clonePressureCurve(s.pressureOpacityCurve);
		}
		return out;
	}

	const applyPreset = (preset: ToolPreset): void => {
		const settings = plugin.toolSettings[getCurrentTool()];
		Object.assign(settings, clonePresetSettings(preset.settings));
		void plugin.saveToolSettings();
		if (sidebarElements) {
			syncToolSettingsSidebar(sidebarElements, settings, getCurrentTool());
		}
		onSizeChange?.();
	};

	const renderPresets = (): void => {
		presetsListEl.empty();
		if (plugin.toolPresets.length === 0) {
			presetsListEl.createDiv({ text: 'No presets yet. Use the save icon in Tool settings to create one.', cls: 'sketchpad-presets-empty' });
			return;
		}
		for (const preset of plugin.toolPresets) {
			const s = preset.settings;
			const row = presetsListEl.createDiv({ cls: 'sketchpad-preset-row' });
			const nameRow = row.createDiv({ cls: 'sketchpad-preset-name-row' });
			const chip = nameRow.createSpan({ cls: 'sketchpad-preset-color-chip' });
			if (s.color) {
				chip.style.setProperty('background-color', s.color);
			}
			nameRow.createDiv({ text: preset.name, cls: 'sketchpad-preset-name' });
			const bottomRow = row.createDiv({ cls: 'sketchpad-preset-bottom' });
			row.addEventListener('click', () => {
				if (!presetsPanelEl.classList.contains('sketchpad-disabled')) {
					applyPreset(preset);
				}
			});
			if (s.tipShape) {
				const canvas = bottomRow.createEl('canvas', { cls: 'sketchpad-preset-preview' });
				drawTipShape(canvas, {
					...plugin.toolSettings[getCurrentTool()],
					tipShape: s.tipShape ?? 'circle',
					tipRotation: s.tipRotation ?? 0,
					tipSquash: s.tipSquash ?? 0,
					tipSkew: s.tipSkew ?? 0,
					color: s.color ?? '#888888',
				}, 2, s.color !== undefined);
			}
			const texts = bottomRow.createDiv({ cls: 'sketchpad-preset-texts' });
			const metaRows = Array.from({ length: 3 }, () => texts.createDiv({ cls: 'sketchpad-preset-meta' }));
			const rowParts: string[][] = [[], [], []];
			if (s.size !== undefined) rowParts[0]!.push(`${Math.round(s.size)}px`);
			if (s.opacity !== undefined) rowParts[0]!.push(`Op ${Math.round(s.opacity)}%`);
			if (s.tipSpacing !== undefined) rowParts[0]!.push(s.spacingEnabled === false ? 'Sp off' : `Sp ${Math.round(s.tipSpacing)}%`);
			if (s.hardness !== undefined) rowParts[1]!.push(`H ${Math.round(s.hardness)}%`);
			if (s.blendMode) rowParts[1]!.push(`${s.blendMode === 'replace-alpha' ? 'Replace alpha' : s.blendMode === 'compare-density' ? 'Compare density' : 'Normal'}`);
			if (s.pressureSize !== undefined) rowParts[2]!.push('Pr size');
			if (s.pressureOpacity !== undefined) rowParts[2]!.push('Pr opacity');
			rowParts.forEach((parts, r) => {
				if (parts.length > 0) {
					metaRows[r]!.createSpan({ text: parts.join(' · ') });
				}
			});
			const menuButton = nameRow.createEl('button', { cls: 'sketchpad-pressure-reset-button sketchpad-preset-menu-button' });
			setIcon(menuButton, 'more-vertical');
			setTooltip(menuButton, 'Preset options');
			menuButton.addEventListener('click', (event) => {
				event.stopPropagation();
				const menu = new Menu();
				menu.addItem((item) => {
					item.setTitle('Rename').setIcon('pencil').onClick(() => {
						new RenamePresetModal(plugin.app, preset.name, plugin.toolPresets.filter((p) => p.id !== preset.id).map((p) => p.name), (name) => {
							preset.name = name;
							void plugin.saveToolSettings();
							plugin.notifyToolPresetsChanged();
						}).open();
					});
				});
				menu.addItem((item) => {
					item.setTitle('Delete').setIcon('trash-2').setWarning(true).onClick(() => {
						void (async () => {
							const choice = await new Promise<ConfirmChoice>((resolve) => {
								new ConfirmModal(plugin.app, `Delete preset "${preset.name}"?`, resolve, 'Delete', 'Cancel').open();
							});
							if (choice !== 'yes') {
								return;
							}
							plugin.toolPresets = plugin.toolPresets.filter((p) => p.id !== preset.id);
							void plugin.saveToolSettings();
							plugin.notifyToolPresetsChanged();
						})();
					});
				});
				menu.showAtMouseEvent(event);
			});
		}
	};
	renderPresets();

	// Tool settings panel
	const toolSettingsEl = container.createDiv({ cls: 'sketchpad-tool-settings' });

	const toolSettingsTitleEl = toolSettingsEl.createDiv({ text: 'Tool settings', cls: 'sketchpad-tool-sidebar-title' });
	const savePresetButton = toolSettingsTitleEl.createEl('button', { cls: 'sketchpad-pressure-reset-button sketchpad-tool-preset-save-button' });
	setIcon(savePresetButton, 'save');
	setTooltip(savePresetButton, 'Save tool preset');
	savePresetButton.addEventListener('click', () => {
		const settings = plugin.toolSettings[getCurrentTool()];
		new ToolPresetModal(plugin.app, plugin.toolPresets.map((p) => p.name), settings, (name, groups, overwrite) => {
			const existingIndex = overwrite ? plugin.toolPresets.findIndex((p) => p.name.toLowerCase() === name.toLowerCase()) : -1;
			const preset: ToolPreset = {
				id: existingIndex >= 0 ? plugin.toolPresets[existingIndex]!.id : crypto.randomUUID(),
				name,
				settings: buildPresetSettings(settings, new Set(groups)),
			};
			if (existingIndex >= 0) {
				plugin.toolPresets.splice(existingIndex, 1);
			}
			plugin.toolPresets.unshift(preset);
			void plugin.saveToolSettings();
			plugin.notifyToolPresetsChanged();
		}).open();
	});


	const sliderRow = (label: string, parent: HTMLElement = toolSettingsEl): HTMLDivElement => {
		const row = parent.createDiv({ cls: 'sketchpad-setting-row' });
		row.createEl('label', { text: label });
		return row;
	};

	const tipSection = toolSettingsEl.createDiv({ cls: 'sketchpad-pressure-section sketchpad-tip-section' });
	const tipPreviewCanvas = tipSection.createEl('canvas', { cls: 'sketchpad-tip-preview' });
	const drawTipPreview = (settings: ToolSettings = plugin.toolSettings[getCurrentTool()]): void => drawTipShape(tipPreviewCanvas, settings);
	redrawTipPreview = drawTipPreview;
	drawTipPreview();

	const tipShapeRow = sliderRow('Tip shape', tipSection);
	const tipShapeInput = tipShapeRow.createEl('select');
	tipShapeInput.classList.add('sketchpad-dropdown');
	for (const shape of ['circle', 'square', 'triangle'] as TipShape[]) {
		const option = tipShapeInput.createEl('option', { text: shape.charAt(0).toUpperCase() + shape.slice(1) });
		option.setAttribute('value', shape);
	}
	tipShapeInput.addEventListener('change', () => {
		plugin.toolSettings[getCurrentTool()].tipShape = tipShapeInput.value as TipShape;
		void plugin.saveToolSettings();
		drawTipPreview();
		onSizeChange?.();
	});
	tipSection.appendChild(tipPreviewCanvas);

	const addTipSlider = (label: string, min: number, max: number, suffix: string, set: (value: number) => void) => {
		const row = sliderRow(label, tipSection);
		row.classList.add('sketchpad-tipshape-setting');
		const input = row.createEl('input');
		input.setAttribute('type', 'range');
		input.classList.add('sketchpad-horizontal-slider');
		input.setAttribute('min', String(min));
		input.setAttribute('max', String(max));
		input.setAttribute('step', '1');
		const valueEl = row.createSpan({ cls: 'sketchpad-tool-setting-value' });
		const syncLabel = (): void => {
			const value = Number(input.value);
			valueEl.setText(`${value}${suffix}`);
			input.style.setProperty('--percent', `${((value - min) / (max - min)) * 100}%`);
		};
		input.addEventListener('input', () => {
			set(Number(input.value));
			syncLabel();
			drawTipPreview();
			onSizeChange?.();
		});
		input.addEventListener('change', () => void plugin.saveToolSettings());
		const resetButton = row.createEl('button', { cls: 'sketchpad-pressure-reset-button sketchpad-tip-reset-button' });
		setIcon(resetButton, 'reset');
		setTooltip(resetButton, `Reset ${label.toLowerCase()}`);
		resetButton.addEventListener('click', () => {
			input.value = String((min + max) / 2);
			input.dispatchEvent(new Event('input'));
			void plugin.saveToolSettings();
		});
		syncLabel();
		return { input, valueEl, syncLabel };
	};
	const tipSquash = addTipSlider('Squash', -100, 100, '%', (v) => { plugin.toolSettings[getCurrentTool()].tipSquash = v; });
	const tipSkew = addTipSlider('Skew', -300, 300, '', (v) => { plugin.toolSettings[getCurrentTool()].tipSkew = v; });
	const tipRotation = addTipSlider('Rotation', -180, 180, '°', (v) => { plugin.toolSettings[getCurrentTool()].tipRotation = v; });

	const spacingRow = sliderRow('Spacing');
	spacingRow.classList.add('sketchpad-spacing-row');
	const spacingEnabledInput = spacingRow.createEl('input');
	spacingEnabledInput.setAttribute('type', 'checkbox');
	setTooltip(spacingEnabledInput, 'Use spacing between stamps. Turn off to fill the gaps between stamps');
	const tipSpacingInput = spacingRow.createEl('input');
	tipSpacingInput.setAttribute('type', 'range');
	tipSpacingInput.classList.add('sketchpad-horizontal-slider');
	tipSpacingInput.setAttribute('min', '1');
	tipSpacingInput.setAttribute('max', '200');
	tipSpacingInput.setAttribute('step', '1');
	const tipSpacingValueEl = spacingRow.createSpan({ cls: 'sketchpad-tool-setting-value' });
	tipSpacingValueEl.setText(`${tipSpacingInput.value}%`);
	const syncSpacingEnabled = (): void => {
		const enabled = spacingEnabledInput.checked;
		tipSpacingInput.disabled = !enabled;
		tipSpacingValueEl.classList.toggle('sketchpad-spacing-disabled', !enabled);
	};
	spacingEnabledInput.addEventListener('change', () => {
		plugin.toolSettings[getCurrentTool()].spacingEnabled = spacingEnabledInput.checked;
		syncSpacingEnabled();
		void plugin.saveToolSettings();
	});
	tipSpacingInput.addEventListener('input', () => {
		plugin.toolSettings[getCurrentTool()].tipSpacing = Number(tipSpacingInput.value);
		const percent = Math.round(((Number(tipSpacingInput.value) - 1) / 199) * 100);
		tipSpacingInput.style.setProperty('--percent', `${percent}%`);
		tipSpacingValueEl.setText(`${tipSpacingInput.value}%`);
	});
	tipSpacingInput.addEventListener('change', () => void plugin.saveToolSettings());
	spacingEnabledInput.checked = plugin.toolSettings[getCurrentTool()].spacingEnabled;
	syncSpacingEnabled();

	const hardnessRow = sliderRow('Hardness');
	const hardnessInput = hardnessRow.createEl('input');
	hardnessInput.setAttribute('type', 'range');
	hardnessInput.classList.add('sketchpad-horizontal-slider');
	hardnessInput.setAttribute('min', '0');
	hardnessInput.setAttribute('max', '100');
		const hardnessValueEl = hardnessRow.createSpan({ cls: 'sketchpad-tool-setting-value' });
	hardnessValueEl.setText(`${hardnessInput.value}%`);
	hardnessInput.addEventListener('input', () => {
		plugin.toolSettings[getCurrentTool()].hardness = Number(hardnessInput.value);
		const percent = Math.round(Number(hardnessInput.value));
		hardnessInput.style.setProperty('--percent', `${percent}%`);
		hardnessValueEl.setText(`${percent}%`);
	});
	hardnessInput.addEventListener('change', () => void plugin.saveToolSettings());


	const blendRow = sliderRow('Blend mode');
	const blendModeInput = blendRow.createEl('select');
	blendModeInput.classList.add('sketchpad-dropdown');
	const normalBlendOption = blendModeInput.createEl('option', { text: 'Normal' });
	normalBlendOption.setAttribute('value', 'normal');
	const replaceAlphaOption = blendModeInput.createEl('option', { text: 'Replace alpha' });
	replaceAlphaOption.setAttribute('value', 'replace-alpha');
	const compareDensityOption = blendModeInput.createEl('option', { text: ' Compare density ' });
	compareDensityOption.setAttribute('value', 'compare-density');
	blendModeInput.addEventListener('change', () => {
		switch (blendModeInput.value) {
			case 'normal':
				plugin.toolSettings[getCurrentTool()].blendMode = 'normal';
				break;
			case 'replace-alpha':
				plugin.toolSettings[getCurrentTool()].blendMode = 'replace-alpha';
				break;
			case 'compare-density':
				plugin.toolSettings[getCurrentTool()].blendMode = 'compare-density';
				break;
		}
		void plugin.saveToolSettings();
	});

	const pressureSizeSection = toolSettingsEl.createDiv({ cls: 'sketchpad-pressure-section' });
	const pressureSizeTitle = pressureSizeSection.createDiv({ cls: 'sketchpad-pressure-title' });
	pressureSizeTitle.createEl('label', { text: 'Pressure size' });
	const pressureSizeInput = pressureSizeTitle.createEl('input');
	pressureSizeInput.setAttribute('type', 'checkbox');
	pressureSizeInput.title = 'Enable pressure-driven tool size';
	pressureSizeInput.addEventListener('change', () => {
		plugin.toolSettings[getCurrentTool()].pressureSize = pressureSizeInput.checked;
		void plugin.saveToolSettings();
	});
	const pressureSizeCurveResetButton = pressureSizeTitle.createEl('button');
	pressureSizeCurveResetButton.classList.add('sketchpad-pressure-reset-button');
	setIcon(pressureSizeCurveResetButton, 'reset');
	setTooltip(pressureSizeCurveResetButton, 'Reset pressure size curve');
	pressureSizeCurveResetButton.addEventListener('click', () => {
		const nextCurve = clonePressureCurve(DEFAULT_PRESSURE_CURVE);
		plugin.toolSettings[getCurrentTool()].pressureSizeCurve = nextCurve;
		pressureSizeCurveEditor.setCurve(nextCurve);
		void plugin.saveToolSettings();
	});
	const pressureSizeCurveEditor = buildPressureCurveEditor(pressureSizeSection, DEFAULT_PRESSURE_CURVE, (curve: PressureCurve) => {
		plugin.toolSettings[getCurrentTool()].pressureSizeCurve = curve;
	});
	pressureSizeCurveEditor.canvas.addEventListener('pointerup', () => void plugin.saveToolSettings());

	const minimumSizeRow = toolSettingsEl.createDiv({ cls: 'sketchpad-setting-row' });
	minimumSizeRow.createEl('label', { text: 'Minimum size 1 pixel' });
	setTooltip(minimumSizeRow, 'Enable to keep the tool size to at least 1 pixel');
	const minimumSizeInput = minimumSizeRow.createEl('input');
	minimumSizeInput.setAttribute('type', 'checkbox');
	minimumSizeInput.addEventListener('change', () => {
		plugin.toolSettings[getCurrentTool()].minimumSize = minimumSizeInput.checked;
		void plugin.saveToolSettings();
	});

	const pressureOpacitySection = toolSettingsEl.createDiv({ cls: 'sketchpad-pressure-section' });
	const pressureOpacityTitle = pressureOpacitySection.createDiv({ cls: 'sketchpad-pressure-title' });
	pressureOpacityTitle.createEl('label', { text: 'Pressure opacity' });
	const pressureOpacityInput = pressureOpacityTitle.createEl('input');
	pressureOpacityInput.setAttribute('type', 'checkbox');
	pressureOpacityInput.title = 'Enable pressure-driven tool opacity';
	pressureOpacityInput.addEventListener('change', () => {
		plugin.toolSettings[getCurrentTool()].pressureOpacity = pressureOpacityInput.checked;
		void plugin.saveToolSettings();
	});
	const pressureOpacityCurveResetButton = pressureOpacityTitle.createEl('button');
	pressureOpacityCurveResetButton.classList.add('sketchpad-pressure-reset-button');
	setIcon(pressureOpacityCurveResetButton, 'reset');
	setTooltip(pressureOpacityCurveResetButton, 'Reset pressure opacity curve');
	pressureOpacityCurveResetButton.addEventListener('click', () => {
		const nextCurve = clonePressureCurve(DEFAULT_PRESSURE_CURVE);
		plugin.toolSettings[getCurrentTool()].pressureOpacityCurve = nextCurve;
		pressureOpacityCurveEditor.setCurve(nextCurve);
		void plugin.saveToolSettings();
	});
	const pressureOpacityCurveEditor = buildPressureCurveEditor(pressureOpacitySection, DEFAULT_PRESSURE_CURVE, (curve: PressureCurve) => {
		plugin.toolSettings[getCurrentTool()].pressureOpacityCurve = curve;
	});
	pressureOpacityCurveEditor.canvas.addEventListener('pointerup', () => void plugin.saveToolSettings());

	const pressureReadoutEl = toolSettingsEl.createDiv({ cls: 'sketchpad-pressure-readout' });
	pressureReadoutEl.setText('Pointer:\u00a0- · raw:\u00a0- · used:\u00a0-');

	const okhslPickerButton = verticalControls.createEl('button', { cls: 'sketchpad-expand-collapse-button' });
	verticalControls.insertBefore(okhslPickerButton, verticalControls.firstChild);
	setIcon(okhslPickerButton, 'palette');
	setTooltip(okhslPickerButton, 'Toggle color picker panel');
	okhslPickerButton.classList.add('sketchpad-okhsl-expand-button');

	const setOkhslPickerVisible = (visible: boolean): void => {
		if (!okhslPicker) {
			return;
		}
		okhslPicker.panelEl.classList.toggle('sketchpad-collapsed', !visible);
		okhslPickerButton.classList.toggle('is-active', visible);
	};

	okhslPickerButton.addEventListener('click', () => {
		const visible = okhslPicker?.panelEl.classList.contains('sketchpad-collapsed') ?? true;
		setOkhslPickerVisible(visible);
		plugin.okhslPickerCollapsed = !visible;
		void plugin.saveToolSettings();
	});

	const toolSettingsPanelButton = verticalControls.createEl('button', { cls: 'sketchpad-expand-collapse-button' });
	verticalControls.insertBefore(toolSettingsPanelButton, okhslPickerButton.nextSibling);
	setIcon(toolSettingsPanelButton, 'gear');
	setTooltip(toolSettingsPanelButton, 'Toggle tool settings panel');

	const setToolSettingsVisible = (visible: boolean): void => {
		toolSettingsEl.classList.toggle('sketchpad-collapsed', !visible);
		toolSettingsPanelButton.classList.toggle('is-active', visible);
	};
	
	toolSettingsPanelButton.addEventListener('click', () => {
		const visible = toolSettingsEl.classList.contains('sketchpad-collapsed');
		setToolSettingsVisible(visible);
		plugin.toolSettingsCollapsed = !visible;
		void plugin.saveToolSettings();
	});

	const presetsPanelButton = verticalControls.createEl('button', { cls: 'sketchpad-expand-collapse-button' });
	verticalControls.insertBefore(presetsPanelButton, toolSettingsPanelButton);
	setIcon(presetsPanelButton, 'bookmark');
	setTooltip(presetsPanelButton, 'Toggle tool presets panel');

	const setPresetsVisible = (visible: boolean): void => {
		presetsPanelEl.classList.toggle('sketchpad-collapsed', !visible);
		presetsPanelButton.classList.toggle('is-active', visible);
	};

	presetsPanelButton.addEventListener('click', () => {
		const visible = presetsPanelEl.classList.contains('sketchpad-collapsed');
		setPresetsVisible(visible);
		if (visible) {
			renderPresets();
		}
		plugin.presetsPanelCollapsed = !visible;
		void plugin.saveToolSettings();
	});

	// apply the persisted collapsed state the panels
	setOkhslPickerVisible(!plugin.okhslPickerCollapsed);
	setToolSettingsVisible(!plugin.toolSettingsCollapsed);
	setPresetsVisible(!plugin.presetsPanelCollapsed);

	// add drag handle in minimal mode
	if (plugin.minimalUI) {
		const panelMoveButton = verticalControls.createEl('button', { cls: 'sketchpad-panel-move-button' });
		setIcon(panelMoveButton, 'move');
		setTooltip(panelMoveButton, 'Drag to move the right sidebar');
		verticalControls.insertBefore(panelMoveButton, verticalControls.lastChild);
		const shell = container.parentElement;
		if (shell) {
			wirePanelDrag(panelMoveButton, container, shell, (position) => {
				plugin.rightSidebarPos = position;
				void plugin.saveToolSettings();
			}, 'right');
		}
	}

	sidebarElements = {
		sizeInput,
		sizeValueEl,
		opacityInput,
		opacityValueEl,
		hardnessInput,
		hardnessValueEl,
		tipSpacingInput,
		tipSpacingValueEl,
		spacingEnabledInput,
		colorInput,
		blendModeInput,
		pressureSizeInput,
		pressureOpacityInput,
		minimumSizeInput,
		pressureSizeCurveEditor,
		pressureOpacityCurveEditor,
		pressureSizeCurveResetButton,
		pressureOpacityCurveResetButton,
		pressureReadoutEl,
		okhslPicker,
		tipShapeInput,
		tipRotation,
		tipSquash,
		tipSkew,
		redrawTipPreview: (settings) => redrawTipPreview(settings),
		refreshPresets: renderPresets,
	};
	return sidebarElements;
}

export function sizeToSlider(size: number): number {
	const t = Math.sqrt((size - 1) / (TOOL_TIP_MAX_SIZE - 1));
	return Math.round(t * 100);
}
export function sliderToSize(sizeValue: number): number {
	const t = sizeValue / 100;
	const size = 1 + (TOOL_TIP_MAX_SIZE - 1) * t*t; // quadratic scaling for better control at small sizes
	return Math.round(size);
}


export function syncToolSettingsSidebar(elements: ToolSettingsSidebarElements, settings: ToolSettings, displayTool: ToolName): void {
	elements.sizeInput.value = String(sizeToSlider(settings.size));
	elements.sizeValueEl.setText(`${settings.size}px`);
	elements.opacityInput.value = String(settings.opacity);
	elements.opacityValueEl.setText(`${settings.opacity}%`);
	
	elements.tipShapeInput.value = settings.tipShape;
	elements.tipRotation.input.value = String(settings.tipRotation);
	elements.tipRotation.syncLabel();
	elements.tipSquash.input.value = String(settings.tipSquash);
	elements.tipSquash.syncLabel();
	elements.tipSkew.input.value = String(settings.tipSkew);
	elements.tipSkew.syncLabel();
	elements.redrawTipPreview(settings);
	elements.hardnessInput.value = String(settings.hardness);
	const percent = Math.round(Number(elements.hardnessInput.value));
	elements.hardnessInput.style.setProperty('--percent', `${percent}%`);
	elements.hardnessValueEl.setText(`${percent}%`);
	elements.tipSpacingInput.value = String(settings.tipSpacing);
	elements.tipSpacingValueEl.setText(`${settings.tipSpacing}%`);
	elements.tipSpacingInput.style.setProperty('--percent', `${((settings.tipSpacing - 1) / 199) * 100}%`);
	elements.spacingEnabledInput.checked = settings.spacingEnabled;
	elements.tipSpacingInput.disabled = !settings.spacingEnabled;
	elements.tipSpacingValueEl.classList.toggle('sketchpad-spacing-disabled', !settings.spacingEnabled);

	const isEraser = displayTool === 'eraser';

	elements.colorInput.disabled = isEraser;
	elements.colorInput.title = isEraser ? 'Not used by the eraser' : '';
	if (!isEraser) {
		elements.colorInput.value = settings.color;
	}
	syncOkhslColorPicker(elements.okhslPicker, settings.color, displayTool);
	elements.blendModeInput.value = settings.blendMode;
	elements.blendModeInput.disabled = isEraser;
	elements.blendModeInput.title = isEraser ? 'Not used by the eraser' : '';
	elements.pressureSizeInput.checked = settings.pressureSize;
	elements.pressureOpacityInput.checked = settings.pressureOpacity;
	elements.minimumSizeInput.checked = settings.minimumSize;
	elements.pressureSizeCurveEditor.setCurve(settings.pressureSizeCurve);
	elements.pressureOpacityCurveEditor.setCurve(settings.pressureOpacityCurve);
}
