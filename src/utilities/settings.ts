import { PluginSettingTab, Setting, setIcon, type SliderComponent, type TextComponent } from 'obsidian';
import SketchpadPlugin from '../main';
import type { LayerName, RotateAction, SizeAction, ViewTool } from './types';
import { MODIFIER_HOTKEY_KEYS, MIN_ROTATE_SENSITIVITY, MAX_ROTATE_SENSITIVITY, MIN_ROTATION_SNAP, MAX_ROTATION_SNAP, DEFAULT_FILE_NAME, DEFAULT_IMAGE_WIDTH, DEFAULT_IMAGE_HEIGHT, MAX_IMAGE_DIMENSION, MAX_GRID_SIZE, AUTOSAVE_INTERVAL_OPTIONS, DEFAULT_PREDICTION_DISTANCE_MS, MIN_PREDICTION_DISTANCE_MS, MAX_PREDICTION_DISTANCE_MS, MIN_PREDICTION_SENSITIVITY, MAX_PREDICTION_SENSITIVITY, DEFAULT_PREDICTION_SENSITIVITY, COLOR_SWATCH_COUNT_OPTIONS, DEFAULT_COLOR_SWATCHES } from './constants';
import { normalizeHotkeyKey, sanitizeColorSwatches } from './utils';
import { ConfirmModal, type ConfirmChoice } from '../modals/confirm-modal';
import {
    ROTATE_HOTKEY_ACTIONS,
    ROTATE_HOTKEY_LABELS,
    SIZE_HOTKEY_ACTIONS,
    SIZE_HOTKEY_LABELS,
    TOOL_HOTKEY_LABELS,
    TOOL_HOTKEY_TOOLS,
    clearHotkey,
    describeHotkeyOwner,
    displayHotkeyKey,
    findHotkeyOwner,
    readHotkey,
    sameHotkeyOwner,
    unbindHotkeyOwner,
    writeHotkey,
    type HotkeyBindings,
    type HotkeyOwner,
} from './hotkeys';

const IGNORED_HOTKEY_KEYS = new Set([
	'CapsLock', 'Escape', 'Tab',
	'Process', 'Dead', 'AltGraph', 'NumLock', 'ScrollLock',
]);

export class SketchpadSettingTab extends PluginSettingTab 
{
    plugin: SketchpadPlugin;

    private readonly hotkeyRefreshers = new Set<() => void>();

    // True while a key-conflict dialog is open
    private hotkeyDecisionPending = false;

    constructor(plugin: SketchpadPlugin) {
        super(plugin.app, plugin);
        this.plugin = plugin;
    }
    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        this.hotkeyRefreshers.clear();

        new Setting(containerEl)
            .setName('Enable touch to draw')
            .setDesc(createFragment((frag) => {
                frag.appendText('If disabled, one finger pans the canvas. Two fingers also pan, pinch to zoom, and twist to rotate. Two-finger tap to undo. Three-finger tap to redo.');
                frag.createEl('br');
                frag.appendText('When enabled, one finger will draw instead of panning the canvas. All other touch controls remain the same.');
            }))
            .addToggle((toggle) => {
                toggle
                    .setValue(this.plugin.touchToDrawEnabled)
                    .onChange(async (value) => {
                        this.plugin.touchToDrawEnabled = value;
                        await this.plugin.saveToolSettings();
                    });
            });

        new Setting(containerEl)
            .setName('Enable minimal UI')
            .setDesc('Disable to fully expand the left and right sidebars.')
            .addToggle((toggle) => {
                toggle
                    .setValue(this.plugin.minimalUI)
                    .onChange(async (value) => {
                        this.plugin.minimalUI = value;
                        await this.plugin.saveToolSettings();
                    });
            });
        new Setting(containerEl)
            .setName('Reset sidebar positions')
            .addButton((button) => {
                button
                    .setButtonText('Reset')
                    .onClick(async () => {
                        this.plugin.leftSidebarPos = null;
                        this.plugin.rightSidebarPos = null;
                        await this.plugin.saveToolSettings();
                        this.plugin.resetPanelPositions();
                    });
            });

        new Setting(containerEl)
            .setName('Hide cursor while drawing')
            .setDesc('Hides the cursor while a drawing tool (pencil, pen, brush, eraser) is actively drawing. The cursor remains visible while hovering.')
            .addToggle((toggle) => {
                toggle
                    .setValue(this.plugin.hideCursorWhileDrawing)
                    .onChange(async (value) => {
                        this.plugin.hideCursorWhileDrawing = value;
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyCursorSettingsChanged();
                    });
            });

        new Setting(containerEl)
            .setName('Always show circle cursor')
            .setDesc('Shows a circular cursor outline on the canvas regardless of tip shape settings. The tip preview in tool settings still shows the actual tip shape.')
            .addToggle((toggle) => {
                toggle
                    .setValue(this.plugin.alwaysCircleTipPreview)
                    .onChange(async (value) => {
                        this.plugin.alwaysCircleTipPreview = value;
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyCursorSettingsChanged();
                    });
            });

        new Setting(containerEl)
            .setName('Color swatch count')
            .setDesc('Number of color swatches shown in the color picker panel. Click a swatch to apply its color to the current tool; press and hold a swatch to save the current tool color into it.')
            .addDropdown((dropdown) => {
                for (const count of COLOR_SWATCH_COUNT_OPTIONS) {
                    dropdown.addOption(String(count), String(count));
                }
                dropdown.setValue(String(this.plugin.colorSwatchCount));
                dropdown.onChange(async (value) => {
                    this.plugin.colorSwatchCount = Number.parseInt(value, 10);
                    this.plugin.colorSwatches = sanitizeColorSwatches(this.plugin.colorSwatches, this.plugin.colorSwatchCount);
                    if (this.plugin.colorSwatchCount === 0) this.plugin.colorSwatchesOnly = false;
                    await this.plugin.saveToolSettings();
                    this.plugin.notifyColorSwatchSettingsChanged();
                });
            });

        new Setting(containerEl)
            .setName('Reset color swatches')
            .addButton((button) => {
                button
                    .setButtonText('Reset')
                    .onClick(async () => {
                        const choice = await new Promise<ConfirmChoice>((resolve) => {
                            new ConfirmModal(
                                this.app,
                                'Reset all color swatches to their default colors? This cannot be undone.',
                                resolve,
                                'Reset',
                                'Cancel',
                            ).open();
                        });
                        if (choice !== 'yes') return;
                        this.plugin.colorSwatches = sanitizeColorSwatches(DEFAULT_COLOR_SWATCHES, this.plugin.colorSwatchCount);
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyColorSwatchSettingsChanged();
                    });
            });

        this.addSliderSetting(containerEl, {
            name: `Snap rotation ( ${MIN_ROTATION_SNAP} = OFF )`,
            desc: 'Snap canvas rotation to multiples of this degree value. Only applies to the rotate tool and touch rotate. Rotate hotkeys and rotation slider are not affected.',
            min: MIN_ROTATION_SNAP,
            max: MAX_ROTATION_SNAP,
            value: this.plugin.rotationSnap,
            onChange: (value) => {
                this.plugin.rotationSnap = value;
            },
        });

        new Setting(containerEl)
            .setName('Pointer prediction')
            .setHeading();

        new Setting(containerEl)
            .setName('Enable pointer prediction')
            .setDesc(createFragment((frag) => {
                frag.appendText('Extends the live stroke preview slightly ahead to mask input lag while drawing. May cause visual artifacts on fast strokes. Stroke predictions are never saved to the canvas.');
            }))
            .addToggle((toggle) => {
                toggle
                    .setValue(this.plugin.pointerPredictionEnabled)
                    .onChange(async (value) => {
                        this.plugin.pointerPredictionEnabled = value;
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyPredictionSettingsChanged();
                        // enable/disable the sub-controls
                        distanceSetting.setDisabled(!value);
                        predSensitivitySetting.setDisabled(!value);
                    });
            });

        const distanceSetting = this.addSliderSetting(containerEl, {
            name: 'Prediction distance',
            desc: 'How far ahead of the real stroke the prediction renders. Higher setting hides more input lag but may overshoot on fast strokes.',
            min: MIN_PREDICTION_DISTANCE_MS,
            max: MAX_PREDICTION_DISTANCE_MS,
            value: this.plugin.pointerPredictionDistanceMs,
            onChange: (value) => {
                this.plugin.pointerPredictionDistanceMs = value;
                this.plugin.notifyPredictionSettingsChanged();
            },
        });

        const predSensitivitySetting = this.addSliderSetting(containerEl, {
            name: 'Prediction sensitivity',
            desc: 'How readily prediction engages in response to drawing speed. Lower setting is more stable, higher setting feels more responsive on slow lines.',
            min: MIN_PREDICTION_SENSITIVITY,
            max: MAX_PREDICTION_SENSITIVITY,
            value: this.plugin.pointerPredictionSensitivity,
            onChange: (value) => {
                this.plugin.pointerPredictionSensitivity = value;
                this.plugin.notifyPredictionSettingsChanged();
            },
        });

        // Apply initial disabled state based on the toggle
        const predictionEnabled = this.plugin.pointerPredictionEnabled;
        distanceSetting.setDisabled(!predictionEnabled);
        predSensitivitySetting.setDisabled(!predictionEnabled);

        new Setting(containerEl)
            .setName('Reset prediction settings')
            .addButton((button) => {
                button
                    .setButtonText('Reset to defaults')
                    .onClick(async () => {
                        this.plugin.pointerPredictionDistanceMs = DEFAULT_PREDICTION_DISTANCE_MS;
                        this.plugin.pointerPredictionSensitivity = DEFAULT_PREDICTION_SENSITIVITY;
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyPredictionSettingsChanged();
                        // Refresh the whole settings tab so the sliders update
                        this.display();
                    });
            });

        new Setting(containerEl)
            .setName('Autosave')
            .setHeading();

        let autosaveIntervalSetting: Setting | undefined;
        new Setting(containerEl)
            .setName('Enable autosave')
            .addToggle((toggle) => {
                toggle
                    .setValue(this.plugin.autosaveEnabled)
                    .onChange(async (value) => {
                        this.plugin.autosaveEnabled = value;
                        await this.plugin.saveToolSettings();
                        this.plugin.setupAutosave();
                        autosaveIntervalSetting?.setDisabled(!value);
                    });
            });

        autosaveIntervalSetting = new Setting(containerEl)
            .setName('Autosave interval')
            .addDropdown((dropdown) => {
                for (const minutes of AUTOSAVE_INTERVAL_OPTIONS) {
                    dropdown.addOption(String(minutes), `${minutes} minutes`);
                }
                dropdown.setValue(String(this.plugin.autosaveIntervalMinutes));
                dropdown.onChange(async (value) => {
                    this.plugin.autosaveIntervalMinutes = Number.parseInt(value, 10);
                    await this.plugin.saveToolSettings();
                    this.plugin.setupAutosave();
                });
            });
        autosaveIntervalSetting.setDisabled(!this.plugin.autosaveEnabled);

        new Setting(containerEl)
            .setName('New file defaults')
            .setDesc('Default settings when creating a new sketch. Leave a field empty to use the built-in values.')
            .setHeading();

        new Setting(containerEl)
            .setName('Default file name')
            .addText((text) => {
                text.setPlaceholder(DEFAULT_FILE_NAME);
                text.setValue(this.plugin.defaultFileName);
                text.onChange(async (value) => {
                    this.plugin.defaultFileName = value.trim() || DEFAULT_FILE_NAME;
                    await this.plugin.saveToolSettings();
                });
            });

        new Setting(containerEl)
            .setName('Default image width (4096px max)')
            .addText((text) => {
                text.setPlaceholder(String(DEFAULT_IMAGE_WIDTH));
                text.inputEl.type = 'number';
                text.inputEl.min = '1';
                text.inputEl.max = String(MAX_IMAGE_DIMENSION);
                text.setValue(String(this.plugin.defaultImageWidth));
                text.onChange(async (value) => {
                    const parsed = Number.parseInt(value, 10);
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_IMAGE_DIMENSION) {
                        this.plugin.defaultImageWidth = parsed;
                        await this.plugin.saveToolSettings();
                    }
                });
            });

        new Setting(containerEl)
            .setName('Default image height (4096px max)')
            .addText((text) => {
                text.setPlaceholder(String(DEFAULT_IMAGE_HEIGHT));
                text.inputEl.type = 'number';
                text.inputEl.min = '1';
                text.inputEl.max = String(MAX_IMAGE_DIMENSION);
                text.setValue(String(this.plugin.defaultImageHeight));
                text.onChange(async (value) => {
                    const parsed = Number.parseInt(value, 10);
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_IMAGE_DIMENSION) {
                        this.plugin.defaultImageHeight = parsed;
                        await this.plugin.saveToolSettings();
                    }
                });
            });

        new Setting(containerEl)
            .setName('Default paper color')
            .addText((text) => {
                text.inputEl.type = 'color';
                text.inputEl.classList.add('sketchpad-paper-color-picker');
                text.setValue(this.plugin.defaultPaperColor);
                text.onChange(async (value) => {
                    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
                        this.plugin.defaultPaperColor = value;
                        await this.plugin.saveToolSettings();
                    }
                });
            });

        new Setting(containerEl)
            .setName('Default layer order')
            .setDesc('Layer order used when creating a new sketch. Paper always stays at the bottom.')
            .setHeading();

        this.addDefaultLayerOrderSetting(containerEl);

        new Setting(containerEl)
            .setName('Grid overlay')
            .setHeading();

        new Setting(containerEl)
            .setName(`Cell size (max ${MAX_GRID_SIZE}px)`)
            .addText((text) => {
                text.inputEl.type = 'number';
                text.inputEl.min = '1';
                text.inputEl.max = String(MAX_GRID_SIZE);
                text.setValue(String(this.plugin.gridSize));
                text.onChange(async (value) => {
                    const parsed = Number.parseInt(value, 10);
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_GRID_SIZE) {
                        this.plugin.gridSize = parsed;
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyGridSettingsChanged();
                    }
                });
            });

        new Setting(containerEl)
            .setName('Grid color')
            .addText((text) => {
                text.inputEl.type = 'color';
                text.inputEl.classList.add('sketchpad-paper-color-picker');
                text.setValue(this.plugin.gridColor);
                text.onChange(async (value) => {
                    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
                        this.plugin.gridColor = value;
                        await this.plugin.saveToolSettings();
                        this.plugin.notifyGridSettingsChanged();
                    }
                });
            });

        this.addSliderSetting(containerEl, {
            name: 'Grid opacity',
            min: 0,
            max: 100,
            value: this.plugin.gridOpacity,
            onChange: (value) => {
                this.plugin.gridOpacity = value;
                this.plugin.notifyGridSettingsChanged();
            },
        });

        new Setting(containerEl)
            .setName('Tool hotkeys')
            .setDesc('Tap a key to switch tools. Hold and release a key to use the tool temporarily. Press backspace to clear the key field.')
            .setHeading();

        for (const tool of TOOL_HOTKEY_TOOLS) {
            this.addToolHotkeySetting(containerEl, tool);
        }

        new Setting(containerEl)
            .setName('Canvas rotation hotkeys')
            .setHeading();

        for (const action of ROTATE_HOTKEY_ACTIONS) {
            this.addRotateHotkeySetting(containerEl, action);
        }

        this.addSliderSetting(containerEl, {
            name: 'Rotate sensitivity',
            desc: 'Degrees the canvas rotates per press of a rotate hotkey.',
            min: MIN_ROTATE_SENSITIVITY,
            max: MAX_ROTATE_SENSITIVITY,
            value: this.plugin.rotateSensitivity,
            onChange: (value) => {
                this.plugin.rotateSensitivity = value;
            },
        });

        new Setting(containerEl)
            .setName('Tool tip size hotkeys')
            .setHeading();

        for (const action of SIZE_HOTKEY_ACTIONS) {
            this.addSizeHotkeySetting(containerEl, action);
        }
    }

    // Renders a slider paired with a synced number input. The input and plugin
    // value update on every drag step; disk writes happen when the drag ends.
    private addSliderSetting(
        containerEl: HTMLElement,
        options: {
            name: string;
            desc?: string;
            min: number;
            max: number;
            value: number;
            onChange: (value: number) => void;
        },
    ): Setting {
        const { min, max, value } = options;
        let slider!: SliderComponent;
        let input!: TextComponent;
        let current = value;

        const setting = new Setting(containerEl).setName(options.name);
        if (options.desc) {
            setting.setDesc(options.desc);
        }
        setting.controlEl.classList.add('sketchpad-slider-input-control');

        const apply = (next: number, persist: boolean): void => {
            const changed = next !== current;
            current = next;
            if (slider.getValue() !== next) {
                slider.setValue(next);
            }
            if (input.inputEl.value !== String(next)) {
                input.setValue(String(next));
            }
            if (changed) {
                options.onChange(next);
            }
            if (persist) {
                void this.plugin.saveToolSettings();
            }
        };

        setting.addSlider((s) => {
            slider = s;
            s.setLimits(min, max, 1).setValue(value);
            s.sliderEl.addEventListener('input', () => apply(Math.round(s.getValue()), false));
            s.sliderEl.addEventListener('change', () => apply(Math.round(s.getValue()), true));
        });
        setting.addText((text) => {
            input = text;
            text.inputEl.type = 'number';
            text.inputEl.min = String(min);
            text.inputEl.max = String(max);
            text.inputEl.classList.add('sketchpad-slider-input');
            text.setPlaceholder(String(min));
            text.setValue(String(value));
            text.onChange((raw) => {
                const parsed = Number.parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
                    apply(parsed, true);
                }
            });
            text.inputEl.addEventListener('blur', () => {
                const parsed = Number.parseInt(text.inputEl.value, 10);
                const clamped = Number.isFinite(parsed)
                    ? Math.min(max, Math.max(min, parsed))
                    : current;
                apply(clamped, clamped !== current);
            });
        });

        return setting;
    }

    private addDefaultLayerOrderSetting(containerEl: HTMLElement): void {
        const listEl = containerEl.createDiv({ cls: 'sketchpad-default-layer-order' });
        const render = (): void => {
            listEl.empty();
            // Display top-first: reverse the bottom-to-top stored order.
            const movable = this.plugin.defaultLayerOrder
                .filter((name) => name !== 'Paper')
                .reverse();
            movable.forEach((name, index) => {
                const row = listEl.createDiv({ cls: 'sketchpad-default-layer-order-row' });
                row.createSpan({ text: name });

                const upButton = row.createEl('button', { cls: 'sketchpad-layer-move-button' });
                setIcon(upButton, 'arrow-up');
                upButton.disabled = index === 0; // top-most can't go up
                upButton.addEventListener('click', () => {
                    this.moveDefaultLayer(name, 1);
                    render();
                });

                const downButton = row.createEl('button', { cls: 'sketchpad-layer-move-button' });
                setIcon(downButton, 'arrow-down');
                downButton.disabled = index === movable.length - 1; // bottom-most (above Paper) can't go down
                downButton.addEventListener('click', () => {
                    this.moveDefaultLayer(name, -1);
                    render();
                });
            });
        };
        render();
    }

    private moveDefaultLayer(name: LayerName, direction: -1 | 1): void {
        const order = [...this.plugin.defaultLayerOrder];
        const from = order.indexOf(name);
        if (from <= 0) {
            return;
        }
        const to = from + direction;
        if (to <= 0 || to >= order.length) {
            return;
        }
        const [moving] = order.splice(from, 1);
        if (!moving) {
            return;
        }
        order.splice(to, 0, moving);
        this.plugin.defaultLayerOrder = order;
        void this.plugin.saveToolSettings();
    }

    private addToolHotkeySetting(containerEl: HTMLElement, tool: ViewTool): void {
        this.addHotkeySetting(
            containerEl,
            { kind: 'tool', tool },
            TOOL_HOTKEY_LABELS[tool] ?? tool,
        );
    }

    private addRotateHotkeySetting(containerEl: HTMLElement, action: RotateAction): void {
        this.addHotkeySetting(
            containerEl,
            { kind: 'rotate', action },
            ROTATE_HOTKEY_LABELS[action] ?? action,
        );
    }

    private addSizeHotkeySetting(containerEl: HTMLElement, action: SizeAction): void {
        this.addHotkeySetting(
            containerEl,
            { kind: 'size', action },
            SIZE_HOTKEY_LABELS[action] ?? action,
        );
    }

    // Live view of the bindings the settings tab edits. The objects are the
    // plugin's own, so writes through the hotkey helpers mutate the plugin.
    private bindings(): HotkeyBindings {
        return {
            toolHotkeys: this.plugin.toolHotkeys,
            rotateHotkeys: this.plugin.rotateHotkeys,
            sizeHotkeys: this.plugin.sizeHotkeys,
        };
    }

    private refreshAllHotkeyRows(): void {
        for (const refresh of this.hotkeyRefreshers) {
            refresh();
        }
    }

    private addHotkeySetting(containerEl: HTMLElement, owner: HotkeyOwner, name: string): void {
        new Setting(containerEl)
            .setName(name)
            .addText((text) => {
                text.setPlaceholder('None');
                text.inputEl.readOnly = true;
                const refresh = (): void => {
                    const current = readHotkey(this.bindings(), owner);
                    text.inputEl.value = current ? displayHotkeyKey(current) : '';
                };
                refresh();
                // Registered so a rebind anywhere in the list can update this row.
                this.hotkeyRefreshers.add(refresh);
                text.inputEl.addClass('sketchpad-hotkey-input');

                let capturing = false;
                text.inputEl.addEventListener('focus', () => {
                    if (this.hotkeyDecisionPending) {
                        return;
                    }
                    capturing = true;
                    text.inputEl.value = '';
                });
                text.inputEl.addEventListener('blur', () => {
                    capturing = false;
                    refresh();
                });
                text.inputEl.addEventListener('keydown', (event) => {
                    if (!capturing || this.hotkeyDecisionPending) {
                        return;
                    }
                    event.preventDefault();
                    event.stopPropagation();
                    // Backspace / Delete clears the binding.
                    if (event.key === 'Backspace' || event.key === 'Delete') {
                        clearHotkey(this.bindings(), owner);
                        this.refreshAllHotkeyRows();
                        text.inputEl.blur();
                        void this.plugin.saveToolSettings();
                        return;
                    }
                    const key = normalizeHotkeyKey(event.key);
                    if (!key || IGNORED_HOTKEY_KEYS.has(key)) {
                        return;
                    }
                    // Modifier keys are valid standalone bindings
                    if (MODIFIER_HOTKEY_KEYS.has(key)) {
                        void this.bindHotkey(key, owner, text.inputEl);
                        return;
                    }
                    // Regular keys - only bind single characters with no modifiers held.
                    if (key.length !== 1) {
                        return;
                    }
                    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
                        return;
                    }
                    void this.bindHotkey(key, owner, text.inputEl);
                });
                // Keep the caret from appearing in the read-only-looking field.
                text.inputEl.addEventListener('click', (event) => {
                    event.preventDefault();
                });
            });
    }

    // hoteky must be unique across every tool and action
    private async bindHotkey(key: string, owner: HotkeyOwner, inputEl: HTMLInputElement): Promise<void> {
        const existing = findHotkeyOwner(this.bindings(), key);
        if (existing && !sameHotkeyOwner(existing, owner)) {
            const move = await this.confirmHotkeyMove(key, existing, owner);
            if (!move) {
                this.refreshAllHotkeyRows();
                inputEl.blur();
                return;
            }
            unbindHotkeyOwner(this.bindings(), existing);
        }
        writeHotkey(this.bindings(), owner, key);
        this.refreshAllHotkeyRows();
        inputEl.blur();
        void this.plugin.saveToolSettings();
    }

    private async confirmHotkeyMove(key: string, existing: HotkeyOwner, target: HotkeyOwner): Promise<boolean> {
        this.hotkeyDecisionPending = true;
        try {
            const choice = await new Promise<ConfirmChoice>((resolve) => {
                new ConfirmModal(
                    this.app,
                    `"${displayHotkeyKey(key)}" is already assigned to ${describeHotkeyOwner(existing)}. Reassign it to ${describeHotkeyOwner(target)}?`,
                    resolve,
                    'Reassign',
                    'Keep as is',
                ).open();
            });
            return choice === 'yes';
        } finally {
            this.hotkeyDecisionPending = false;
        }
    }
}
