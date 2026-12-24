import { App, Modal } from 'obsidian';
import { blurControlFocusHandler } from '../utilities/utils';
import type { ToolSettings } from '../utilities/tool-settings';
import { drawTipShape } from '../technical/tip-shape';

const PRESET_GROUPS: [string, string][] = [
	['color', 'Color'],
	['size', 'Size'],
	['opacity', 'Opacity'],
	['tipShape', 'Tip shape'],
	['spacing', 'Spacing'],
	['hardness', 'Hardness'],
	['blendMode', 'Blend mode'],
	['pressureSize', 'Pressure size settings'],
	['pressureOpacity', 'Pressure opacity settings'],
];

function formatGroupValue(key: string, s: ToolSettings): string {
	switch (key) {
		case 'size': return `${Math.round(s.size)}px`;
		case 'opacity': return `${Math.round(s.opacity)}%`;
		case 'spacing': return s.spacingEnabled === false ? 'Off' : `${Math.round(s.tipSpacing)}%`;
		case 'hardness': return `${Math.round(s.hardness)}%`;
		case 'blendMode': return s.blendMode === 'replace-alpha' ? 'Replace alpha' : s.blendMode === 'compare-density' ? 'Compare density' : 'Normal';
		default: return '';
	}
}

// asks for a preset name and which setting groups to save; a duplicate name offers overwrite
export class ToolPresetModal extends Modal {
	private saveButton: HTMLButtonElement | null = null;

	constructor(
		app: App,
		private readonly existingNames: string[],
		private readonly currentSettings: ToolSettings,
		private readonly onSave: (name: string, groups: string[], overwrite: boolean) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.contentEl.empty();
		this.contentEl.addClass('sketchpad-tool-preset-modal');
		this.modalEl.addEventListener('click', blurControlFocusHandler(), true);
		this.contentEl.createEl('h2', { text: 'Save tool preset' });

		const nameInput = this.contentEl.createEl('input', { type: 'text', placeholder: 'Preset name' });
		nameInput.setAttribute('maxlength', '100');
		const errorEl = this.contentEl.createDiv({ cls: 'sketchpad-tool-preset-error' });

		const checkboxes: HTMLInputElement[] = [];
		const tipShapeRowEl = this.contentEl.createDiv({ cls: 'sketchpad-tool-preset-tip-row' });
		const columnsEl = this.contentEl.createDiv({ cls: 'sketchpad-tool-preset-columns' });
		const columnEls = [columnsEl.createDiv({ cls: 'sketchpad-tool-preset-column' }), columnsEl.createDiv({ cls: 'sketchpad-tool-preset-column' })];
		PRESET_GROUPS.forEach(([key, label], i) => {
			const row = (key === 'tipShape' ? tipShapeRowEl : columnEls[i < 5 ? 0 : 1]!).createEl('label', { cls: 'sketchpad-tool-preset-group' });
			const checkbox = row.createEl('input', { type: 'checkbox' });
			checkbox.checked = true;
			checkboxes.push(checkbox);
			row.createSpan({ text: label , cls: 'sketchpad-tool-preset-checkbox-label'});
			if (key === 'tipShape') {
				const canvas = row.createEl('canvas', { cls: 'sketchpad-tool-preset-shape-preview' });
				drawTipShape(canvas, this.currentSettings, 6);
			} else if (key === 'color') {
				const chip = row.createSpan({ cls: 'sketchpad-tool-preset-color-chip sketchpad-tool-preset-group-value' });
				chip.style.setProperty('background-color', this.currentSettings.color);
				row.createSpan({ text: this.currentSettings.color, cls: 'sketchpad-tool-preset-group-value' });
			} else {
				const value = formatGroupValue(key, this.currentSettings);
				if (value) {
					row.createSpan({ text: value, cls: 'sketchpad-tool-preset-group-value' });
				}
			}
		});

		const buttonRow = this.contentEl.createDiv({ cls: 'sketchpad-tool-preset-button-row' });
		this.saveButton = buttonRow.createEl('button', { text: 'Save', cls: 'mod-cta' });
		buttonRow.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());

		const isDuplicate = (): boolean => {
			const name = nameInput.value.trim();
			return name.length > 0 && this.existingNames.some((n) => n.toLowerCase() === name.toLowerCase());
		};
		const checkedGroups = (): string[] =>
			PRESET_GROUPS.filter((_, i) => checkboxes[i]?.checked).map(([key]) => key);
		const untitledName = (): string => {
			const taken = new Set(this.existingNames.map((n) => n.toLowerCase()));
			let n = 1;
			while (taken.has(`untitled preset ${n}`)) {
				n += 1;
			}
			return `Untitled Preset ${n}`;
		};
		const refresh = (): void => {
			const duplicate = isDuplicate();
			if (checkedGroups().length === 0) {
				errorEl.setText('Select at least one setting to save.');
			} else if (duplicate) {
				errorEl.setText('A preset with this name already exists. Saving will overwrite it.');
			} else {
				errorEl.setText('');
			}
			if (this.saveButton) {
				this.saveButton.setText(duplicate ? 'Overwrite' : 'Save');
				this.saveButton.disabled = checkedGroups().length === 0;
			}
		};
		const save = (): void => {
			const name = nameInput.value.trim() || untitledName();
			if (checkedGroups().length === 0) {
				return;
			}
			const groups = checkedGroups();
			const overwrite = isDuplicate();
			this.close();
			this.onSave(name, groups, overwrite);
		};
		this.saveButton.addEventListener('click', save);
		nameInput.addEventListener('input', refresh);
		nameInput.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !(this.saveButton?.disabled)) {
				save();
			}
		});
		for (const checkbox of checkboxes) {
			checkbox.addEventListener('change', refresh);
		}
		refresh();
		nameInput.focus();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
