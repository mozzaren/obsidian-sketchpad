import { App, Modal } from 'obsidian';
import { blurControlFocusHandler } from '../utilities/utils';

// asks for a new name for an existing preset, rejecting empty and duplicate (case-insensitive) names
export class RenamePresetModal extends Modal {
	private saveButton: HTMLButtonElement | null = null;

	constructor(
		app: App,
		private readonly currentName: string,
		private readonly otherNames: string[],
		private readonly onRename: (name: string) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.contentEl.empty();
		this.contentEl.addClass('sketchpad-tool-preset-modal');
		this.modalEl.addEventListener('click', blurControlFocusHandler(), true);
		this.contentEl.createEl('h2', { text: 'Rename preset' });

		const nameInput = this.contentEl.createEl('input', { type: 'text', placeholder: 'Preset name' });
		nameInput.value = this.currentName;
		nameInput.setAttribute('maxlength', '100');
		const errorEl = this.contentEl.createDiv({ cls: 'sketchpad-tool-preset-error' });

		const buttonRow = this.contentEl.createDiv({ cls: 'sketchpad-tool-preset-button-row' });
		this.saveButton = buttonRow.createEl('button', { text: 'Save', cls: 'mod-cta' });
		buttonRow.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());

		const refresh = (): void => {
			const name = nameInput.value.trim();
			const duplicate = name.length > 0 && this.otherNames.some((n) => n.toLowerCase() === name.toLowerCase());
			const unchanged = name.toLowerCase() === this.currentName.toLowerCase();
			if (!name) {
				errorEl.setText('Name is required.');
			} else if (duplicate) {
				errorEl.setText('A preset with this name already exists.');
			} else {
				errorEl.setText('');
			}
			if (this.saveButton) {
				this.saveButton.disabled = !name || duplicate || unchanged;
			}
		};
		const save = (): void => {
			const name = nameInput.value.trim();
			if (!name || this.saveButton?.disabled) {
				return;
			}
			this.close();
			this.onRename(name);
		};
		this.saveButton.addEventListener('click', save);
		nameInput.addEventListener('input', refresh);
		nameInput.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !(this.saveButton?.disabled)) {
				save();
			}
		});
		refresh();
		nameInput.focus();
		nameInput.select();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
