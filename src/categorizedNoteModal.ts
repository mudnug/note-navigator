import type { EventRef } from 'obsidian';

import {
	App,
	MarkdownView,
	Modal,
	Notice,
	TFile,
	TFolder,
	WorkspaceLeaf,
	normalizePath,
	prepareFuzzySearch,
	Platform,
} from 'obsidian';

import type {
	CategorizedNoteInitialValues,
	CategorizedNoteModalButton,
	CategorizedNoteValues,
} from './api';
import type { CategorizedNoteDefaultFolder, CategorizedNoteFallbackFolder, CategorizedNoteLastSelectedFolder } from './settings';

interface ProjectOption {
	id: string;
	isInbox: boolean;
	label: string;
	path: string;
}

/**
 * Where a created categorized note is sent once it is written to the vault.
 * - `foreground`: a new tab that is brought to the foreground.
 * - `background`: a new tab that stays behind the currently active note.
 * - `notice`: no tab, only a dismissible notice linking to the new note.
 */
export type NoteOpenTarget = 'foreground' | 'background' | 'notice';

export class CategorizedNoteModal extends Modal {
	private bodyContainerEl: HTMLElement | null = null;
	private defaultFolderSelect: HTMLSelectElement | null = null;
	private dropdownEl: HTMLElement | null = null;
	private dropdownOpen = false;
	private highlightedIndex = -1;
	private listboxEl: HTMLElement | null = null;
	private modalDocument: Document | null = null;
	private newProjectButton: HTMLButtonElement | null = null;
	private newProjectInput: HTMLInputElement | null = null;
	private newProjectMode = false;
	private pendingDefaultFolder: CategorizedNoteDefaultFolder = 'currentFolder';
	private projectFieldEl: HTMLElement | null = null;
	private projectInput: HTMLInputElement | null = null;
	private projects: ProjectOption[] = [];
	private selectedProject: ProjectOption | null = null;
	private titleInput: HTMLInputElement | null = null;
	private titleManuallyEdited = false;
	private visibleOptions: ProjectOption[] = [];

	private draftFile: TFile | null = null;
	private draftLeaf: WorkspaceLeaf | null = null;
	private markdownView: MarkdownView | null = null;
	private draftPromoted = false;
	private editorChangeRef: EventRef | null = null;
	private previousActiveLeaf: WorkspaceLeaf | null = null;

	constructor(
		app: App,
		private onDismiss: () => void,
		private projectsFolder: string,
		private inboxFolder: string,
		private initialValues?: CategorizedNoteInitialValues,
		private buttons: CategorizedNoteModalButton[] = [],
		private shouldAddProjectLinkFirstLine: () => boolean = () => false,
		private configuredProjectSelector: 'dropdown' | 'listbox' = 'dropdown',
		private configuredDefaultFolder: CategorizedNoteDefaultFolder = 'currentFolder',
		private lastSelectedFolder: CategorizedNoteLastSelectedFolder | null = null,
		private onCreatePersist?: (defaultFolder: CategorizedNoteDefaultFolder, lastSelected: CategorizedNoteLastSelectedFolder | null) => void | Promise<void>,
		private fallbackFolder: CategorizedNoteFallbackFolder = 'currentFolder',
	) {
		super(app);
		this.pendingDefaultFolder = this.normalizeDefaultFolder(this.configuredDefaultFolder);
	}

	onOpen(): void {
		// Remembered before the draft tab steals focus so background creates can
		// hand focus back to the note the user was reading.
		this.previousActiveLeaf = this.app.workspace.getMostRecentLeaf() ?? null;

		const { contentEl } = this;
		contentEl.empty();
		this.titleEl.setText('Categorized note');
		this.modalEl.addClass('qcn-modal');

		const form = contentEl.createDiv({ cls: 'qcn-form' });

const titleField = form.createDiv({ cls: 'qcn-field' });
this.titleInput = titleField.createEl('input', { cls: 'qcn-title-input' });
		this.titleInput.type = 'text';
		this.titleInput.value = this.initialValues?.title ?? `${this.datePrefix()} `;
		this.titleManuallyEdited = this.initialValues?.title !== undefined;
		this.titleInput.addEventListener('input', () => {
			this.titleManuallyEdited = true;
		});

const bodyField = form.createDiv({ cls: 'qcn-field qcn-body-field' });
this.bodyContainerEl = bodyField.createDiv({ cls: 'qcn-body-editor' });

		const projectField = form.createDiv({ cls: 'qcn-field qcn-project-field' });
		this.projectFieldEl = projectField;
		this.renderProjectField();

		const defaultFolderField = form.createDiv({ cls: 'qcn-default-folder-field' });
		defaultFolderField.createEl('label', { text: 'Default folder:' });
		this.defaultFolderSelect = defaultFolderField.createEl('select', { cls: 'qcn-default-folder-select' });
		const defaultFolderOptions: { label: string; value: CategorizedNoteDefaultFolder }[] = [
			{ label: 'Current folder', value: 'currentFolder' },
			{ label: 'Inbox', value: 'inbox' },
			{ label: 'Last selected folder', value: 'lastSelectedFolder' },
			{ label: 'Prefer current project', value: 'preferCurrentProject' },
		];
		for (const option of defaultFolderOptions) {
			const optionEl = this.defaultFolderSelect.createEl('option', { text: option.label });
			optionEl.value = option.value;
		}
		this.defaultFolderSelect.value = this.pendingDefaultFolder;
		this.defaultFolderSelect.addEventListener('change', () => {
			this.pendingDefaultFolder = this.normalizeDefaultFolder(this.defaultFolderSelect?.value);
			this.applyDefaultFolderPreselection();
		});

		const hint = form.createDiv({ cls: 'qcn-hint' });
		hint.createSpan({ text: `${this.modifierKey()}+Enter: create & open` });
		hint.createSpan({ text: `${this.modifierKey()}+Shift+Enter: create in background` });

 	const buttons = form.createDiv({ cls: 'qcn-buttons' });
 	const createButton = buttons.createEl('button', { cls: 'mod-cta', text: 'Create' });
 	createButton.type = 'button';
 	createButton.addEventListener('click', (event) => {
   		const modHeld = Platform.isMacOS ? (event as MouseEvent).metaKey : (event as MouseEvent).ctrlKey;
   		const target: NoteOpenTarget = modHeld ? 'foreground' : 'notice';
   		if (this.newProjectMode) {
   			void this.createProject(this.newProjectInput?.value ?? '').then((created) => {
   				if (created) {
   					this.draftPromoted = true;
   					void this.createNote(target);
   				}
   			});
   			return;
   		}
   		void this.createNote(target);
   	});
	const cancelButton = buttons.createEl('button', { text: 'Cancel' });
	cancelButton.type = 'button';
	cancelButton.addEventListener('click', () => this.close());
	for (const button of this.buttons) {
		const customButton = buttons.createEl('button', { text: button.text });
		customButton.type = 'button';
		customButton.addEventListener('click', () => this.runCustomButton(button));
	}

		this.scope.register(['Mod'], 'Enter', (event) => {
			event.preventDefault();
			if (this.newProjectMode) {
				void this.createProject(this.newProjectInput?.value ?? '').then((created) => {
					if (created) {
						this.draftPromoted = true;
						void this.createNote('foreground');
					}
				});
				return false;
			}
			void this.createNote('foreground');
			return false;
		});
		this.scope.register(['Mod', 'Shift'], 'Enter', (event) => {
			event.preventDefault();
			if (this.newProjectMode) {
				void this.createProject(this.newProjectInput?.value ?? '').then((created) => {
					if (created) {
						this.draftPromoted = true;
						void this.createNote('background');
					}
				});
				return false;
			}
			void this.createNote('background');
			return false;
		});
		this.scope.register([], 'Escape', () => {
			if (this.dropdownOpen) {
				this.closeDropdown();
				return false;
			}
			return true;
		});

		this.modalDocument = this.modalEl.ownerDocument;
		this.modalDocument.addEventListener('mousedown', this.outsideClickHandler, true);
		this.modalDocument.defaultView?.addEventListener('resize', this.windowResizeHandler);

		void this.initializeProjects();
		void this.initializeEditor();
	}

	close(): void {
		if (!this.draftPromoted && this.hasUnsavedContent()) {
			this.promptUnsavedClose();
			return;
		}
		super.close();
	}

	onClose(): void {
		this.modalDocument?.removeEventListener('mousedown', this.outsideClickHandler, true);
		this.modalDocument?.defaultView?.removeEventListener('resize', this.windowResizeHandler);
		this.modalDocument = null;
		this.projectInput?.removeEventListener('keydown', this.projectInputKeydownHandler);
		this.projectInput?.removeEventListener('focusout', this.projectInputBlurHandler);
		if (this.editorChangeRef) {
			this.app.workspace.offref(this.editorChangeRef);
			this.editorChangeRef = null;
		}
		this.draftLeaf?.detach();
		this.draftLeaf = null;
		this.markdownView = null;
		this.previousActiveLeaf = null;

		if (this.draftFile) {
			try {
				const existing = this.app.vault.getAbstractFileByPath(this.draftFile.path);
				if (existing) {
					void this.app.fileManager.trashFile(this.draftFile).catch(() => {
						// Ignore draft cleanup errors
					});
				}
			} catch {
				// Ignore draft cleanup errors
			}
		}
		this.draftFile = null;
		this.draftPromoted = false;

		this.titleEl.empty();
		this.contentEl.empty();
		this.defaultFolderSelect = null;
		this.onDismiss();
	}

	focusBody(): void {
		this.markdownView?.editor.focus();
	}

	private hasUnsavedContent(): boolean {
		const body = this.markdownView?.editor.getValue()?.trim() ?? '';
		const title = this.titleInput?.value?.trim() ?? '';
		const datePrefix = this.datePrefix();
		return body.length > 0 || (title.length > 0 && title !== datePrefix && title !== `${datePrefix} `);
	}

	private promptUnsavedClose(): void {
		const confirmModal = new UnsavedChangesModal(this.app, {
			onDiscard: () => {
				confirmModal.close();
				super.close();
			},
			onSave: () => {
				confirmModal.close();
				void this.createNote('notice');
			},
		});
		confirmModal.open();
	}

	private modifierKey(): string {
		return Platform.isMacOS ? 'Cmd' : 'Ctrl';
	}

	private async initializeEditor(): Promise<void> {
		const draftPath = normalizePath(`${this.inboxFolder}/.drafts/quick-note-draft-${Date.now()}.md`);
		const draftDir = draftPath.split('/').slice(0, -1).join('/');
		await this.ensureFolderExists(draftDir);
		this.draftFile = await this.app.vault.create(draftPath, '');

		const leaf = this.app.workspace.getLeaf('tab');
		const view = new MarkdownView(leaf);
		await leaf.open(view);
		view.setViewData(this.initialValues?.details ?? '', false);

		this.draftLeaf = leaf;
		this.markdownView = view;

		if (this.bodyContainerEl) {
			this.bodyContainerEl.empty();
			this.bodyContainerEl.appendChild(view.containerEl);
		}

		this.editorChangeRef = this.app.workspace.on('editor-change', (_editor, info) => {
			if (info === view) {
				this.updateTitleFromBody();
			}
		});

		window.setTimeout(() => this.focusBody(), 0);
	}

	private readonly outsideClickHandler = (event: MouseEvent): void => {
		const NodeConstructor = this.modalDocument?.defaultView?.Node;
		if (!this.dropdownOpen || !NodeConstructor || !(event.target instanceof NodeConstructor)) return;
		if (this.projectInput?.contains(event.target) || this.dropdownEl?.contains(event.target)) return;
		this.closeDropdown();
	};

	private readonly projectInputKeydownHandler = (event: KeyboardEvent): void => {
		if (!this.dropdownOpen) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			this.moveHighlight(1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			this.moveHighlight(-1);
		} else 		if (event.key === 'Enter' || event.key === 'Tab') {
			event.preventDefault();
			this.confirmHighlighted();
		}
	};

	private readonly projectInputBlurHandler = (event: FocusEvent): void => {
		const relatedTarget = event.relatedTarget as Node | null;
		if (
			relatedTarget &&
			(this.projectInput?.contains(relatedTarget) ||
				this.dropdownEl?.contains(relatedTarget))
		) {
			return;
		}
		this.closeDropdown();
	};

	private async initializeProjects(): Promise<void> {
		this.projects = this.buildProjectOptions();
		this.selectedProject = this.determinePreselection();
		this.reorderProjects();
		if (this.effectiveProjectSelector() === 'listbox') {
			this.renderListbox();
		} else {
			this.updateProjectInput();
		}
	}

	private buildProjectOptions(): ProjectOption[] {
		const options: ProjectOption[] = [];
		const currentFolder = this.app.fileManager.getNewFileParent(
			this.app.workspace.getActiveFile()?.path ?? '',
		);
		const projectsFolder = this.projectsFolder
			? this.app.vault.getFolderByPath(normalizePath(this.projectsFolder))
			: this.app.vault.getRoot();
		if (projectsFolder) {
			for (const child of projectsFolder.children) {
				if (child instanceof TFolder && child.path !== currentFolder.path) {
					options.push({
						id: child.name,
						isInbox: false,
						label: child.name,
						path: child.path,
					});
				}
			}
		}
		options.push({
			id: 'current-folder',
			isInbox: true,
			label: 'Current folder',
			path: currentFolder.path,
		});
		options.push({
			id: 'inbox',
			isInbox: true,
			label: 'Inbox',
			path: normalizePath(`${this.inboxFolder}/${this.datePrefix().slice(0, 4)}`),
		});
		return options;
	}

	private normalizeDefaultFolder(value: unknown): CategorizedNoteDefaultFolder {
		const valid: CategorizedNoteDefaultFolder[] = ['currentFolder', 'inbox', 'lastSelectedFolder', 'preferCurrentProject'];
		return valid.includes(value as CategorizedNoteDefaultFolder) ? value as CategorizedNoteDefaultFolder : 'currentFolder';
	}

	private normalizeFallbackFolder(value: unknown): CategorizedNoteFallbackFolder {
		return value === 'inbox' ? 'inbox' : 'currentFolder';
	}

	private resolveFallbackFolder(fallback: CategorizedNoteFallbackFolder): ProjectOption | null {
		const normalized = this.normalizeFallbackFolder(fallback);
		return this.projects.find((option) => option.id === (normalized === 'inbox' ? 'inbox' : 'current-folder')) ?? null;
	}

	private resolveLastSelected(): ProjectOption | null {
		const last = this.lastSelectedFolder;
		if (!last || (!last.id && !last.path)) return null;
		if (last.id === 'inbox' || last.id === 'current-folder') {
			const synthetic = this.projects.find((option) => option.isInbox && option.id === last.id);
			if (synthetic) return synthetic;
		}
		return (
			this.projects.find((option) => !option.isInbox && option.path === last.path) ??
			this.projects.find((option) => !option.isInbox && option.id === last.id) ??
			null
		);
	}

	private applyDefaultFolderPreselection(): void {
		if (this.dropdownOpen) this.closeDropdown();
		if (this.projects.length === 0) return;
		this.selectedProject = this.determinePreselection(this.pendingDefaultFolder);
		this.reorderProjects();
		if (this.effectiveProjectSelector() === 'listbox') {
			this.renderListbox();
		} else {
			this.updateProjectInput();
		}
	}

	private determinePreselection(mode: CategorizedNoteDefaultFolder = this.pendingDefaultFolder): ProjectOption | null {
		const normalizedMode = this.normalizeDefaultFolder(mode);
		let resolved: ProjectOption | null;
		if (normalizedMode === 'currentFolder') {
			resolved = this.projects.find((option) => option.id === 'current-folder') ?? null;
		} else if (normalizedMode === 'inbox') {
			resolved = this.projects.find((option) => option.id === 'inbox') ?? null;
		} else if (normalizedMode === 'lastSelectedFolder') {
			resolved = this.resolveLastSelected() ?? this.resolveFallbackFolder(this.fallbackFolder);
		} else {
			const activePath = this.app.workspace.getActiveFile()?.path ?? '';
			const projectsFolder = normalizePath(this.projectsFolder);
			const prefix = projectsFolder ? `${projectsFolder}/` : '';
			if (activePath && (projectsFolder ? activePath.startsWith(prefix) : true)) {
				const projectName = activePath.slice(prefix.length).split('/')[0];
				resolved = this.projects.find((option) => !option.isInbox && option.id === projectName) ?? null;
				if (resolved) return resolved;
			}
			// Outside a project folder, use the configured fallback.
			resolved = this.resolveFallbackFolder(this.fallbackFolder);
		}
		return (
			resolved ??
			this.projects.find((option) => option.id === 'current-folder') ??
			this.projects.find((option) => option.id === 'inbox') ??
			this.projects[0] ??
			null
		);
	}

	private reorderProjects(): void {
		const preferred = this.selectedProject;
		const inbox = this.projects.find((option) => option.id === 'inbox') ?? null;
		const currentFolder =
			this.projects.find((option) => option.id === 'current-folder') ?? null;
		const remaining = this.projects.filter(
			(option) =>
				option !== preferred && option !== inbox && option !== currentFolder,
		);
		remaining.sort((a, b) => a.label.localeCompare(b.label));
		const ordered: ProjectOption[] = [];
		if (inbox) ordered.push(inbox);
		if (currentFolder) ordered.push(currentFolder);
		if (
			preferred &&
			preferred !== inbox &&
			preferred !== currentFolder
		) {
			ordered.push(preferred);
		}
		ordered.push(...remaining);
		this.projects = ordered;
	}

	private updateProjectInput(): void {
		if (!this.projectInput || !this.selectedProject) return;
		this.projectInput.value = this.getProjectDisplayValue(this.selectedProject);
	}

	private getProjectDisplayValue(option: ProjectOption): string {
		return option.isInbox || option.id === 'inbox' || option.id === 'current-folder'
			? `${option.label} — ${option.path}`
			: option.path;
	}

	private effectiveProjectSelector(): 'dropdown' | 'listbox' {
		if (this.configuredProjectSelector !== 'listbox') return 'dropdown';
		const viewportHeight = this.modalDocument?.defaultView?.innerHeight ?? window.innerHeight;
		return viewportHeight < 700 ? 'dropdown' : 'listbox';
	}

	private renderProjectField(): void {
		const field = this.projectFieldEl;
		if (!field) return;
		field.empty();
		this.listboxEl = null;
		this.dropdownEl = null;
		this.projectInput = null;
		this.newProjectButton = null;
		this.newProjectInput = null;
		this.dropdownOpen = false;
		this.highlightedIndex = -1;

		const header = field.createDiv({ cls: 'qcn-project-field-header' });
		const headerRow = header.createDiv({ cls: 'qcn-project-field-header-row' });
		this.newProjectButton = headerRow.createEl('button', {
			cls: 'qcn-new-project-btn',
			text: 'New project',
		});
		this.newProjectButton.type = 'button';

		this.newProjectInput = headerRow.createEl('input', {
			attr: { placeholder: 'Project folder name', type: 'text' },
			cls: 'qcn-new-project-input',
		});
		this.newProjectInput.hidden = true;

		this.newProjectButton.addEventListener('click', () => this.setNewProjectMode(!this.newProjectMode));

		if (this.effectiveProjectSelector() === 'listbox') {
			this.listboxEl = header.createDiv({ cls: 'qcn-project-listbox' });
			this.renderListbox();
			this.applyNewProjectMode();
			return;
		}

		this.projectInput = header.createEl('input', { cls: 'qcn-project-input' });
		this.projectInput.type = 'text';
		this.projectInput.addEventListener('focus', () => this.openDropdown());
		this.projectInput.addEventListener('click', () => this.openDropdown());
		this.projectInput.addEventListener('input', () => this.renderDropdown(this.projectInput?.value ?? ''));
		this.projectInput.addEventListener('keydown', this.projectInputKeydownHandler);
		this.projectInput.addEventListener('focusout', this.projectInputBlurHandler);
		this.dropdownEl = header.createDiv({ cls: 'qcn-project-dropdown' });
		this.updateProjectInput();
		this.applyNewProjectMode();
	}

	private setNewProjectMode(enabled: boolean): void {
		this.newProjectMode = enabled;
		this.applyNewProjectMode();
		if (enabled) {
			this.closeDropdown();
			this.modalDocument?.defaultView?.setTimeout(() => this.newProjectInput?.focus(), 0);
		} else if (this.newProjectInput) {
			this.newProjectInput.value = '';
		}
	}

	private applyNewProjectMode(): void {
		const enabled = this.newProjectMode;
		if (this.newProjectButton) this.newProjectButton.setText(enabled ? 'Use existing' : 'New project');
		if (this.newProjectInput) this.newProjectInput.hidden = !enabled;
		this.setProjectSelectorDisabled(enabled);
	}

	private setProjectSelectorDisabled(disabled: boolean): void {
		if (this.projectInput) this.projectInput.disabled = disabled;
		if (this.listboxEl) {
			this.listboxEl.toggleClass('is-disabled', disabled);
			this.listboxEl.setAttribute('aria-disabled', String(disabled));
		}
	}

	private async createProject(inputName: string): Promise<boolean> {
		const name = inputName.trim();
		const hasControlCharacters = [...name].some((character) => {
			const code = character.charCodeAt(0);
			return code < 32 || code === 127;
		});
		if (!name || name === '.' || name === '..' || /[\\/:*?"<>|]/.test(name) || hasControlCharacters || name.endsWith('.')) {
			new Notice('Enter a valid project folder name.');
			return false;
		}

		const projectsFolder = this.projectsFolder ? normalizePath(this.projectsFolder) : '';
		const projectPath = normalizePath(projectsFolder ? `${projectsFolder}/${name}` : name);
		if (this.app.vault.getAbstractFileByPath(projectPath)) {
			new Notice(`A folder named "${name}" already exists.`);
			return false;
		}

		try {
			await this.ensureFolderExists(projectPath);
			this.newProjectMode = false;
			await this.refreshProjects(projectPath);
			return true;
		} catch (error) {
			new Notice(this.errorMessage(error));
			return false;
		}
	}

	private async refreshProjects(selectedProjectPath: string): Promise<void> {
		this.projects = this.buildProjectOptions();
		this.selectedProject =
			this.projects.find((option) => option.path === selectedProjectPath) ??
			this.determinePreselection();
		this.reorderProjects();
		this.renderProjectField();
	}

	private readonly windowResizeHandler = (): void => {
		if (!this.projectFieldEl) return;
		const current = this.listboxEl ? 'listbox' : 'dropdown';
		if (this.effectiveProjectSelector() !== current) {
			this.renderProjectField();
		}
	};

	private renderListbox(): void {
		const listbox = this.listboxEl;
		if (!listbox) return;
		listbox.empty();

		this.projects.forEach((option) => {
			const item = listbox.createDiv({ cls: 'qcn-project-listbox-item' });
			item.toggleClass('selected', option === this.selectedProject);
			const label = this.getProjectDisplayValue(option);
			item.createSpan({ text: label });
			item.addEventListener('click', () => {
				this.selectProject(option);
			});
		});
	}

	private openDropdown(): void {
		if (!this.dropdownEl || !this.projectInput) return;
		this.dropdownOpen = true;
		this.projectInput.select();
		this.positionDropdown();
		this.renderDropdown('');
	}

	private closeDropdown(): void {
		this.dropdownOpen = false;
		this.highlightedIndex = -1;
		if (this.dropdownEl) {
			this.dropdownEl.empty();
			this.dropdownEl.toggleClass('is-open', false);
			this.dropdownEl.removeAttribute('style');
		}
		this.updateProjectInput();
	}

	private positionDropdown(): void {
		if (!this.dropdownEl || !this.projectInput) return;
		const rect = this.projectInput.getBoundingClientRect();
		this.dropdownEl.style.left = `${rect.left}px`;
		this.dropdownEl.style.width = `${rect.width}px`;
		this.dropdownEl.style.top = `${rect.bottom + 4}px`;
	}

	private renderDropdown(query: string): void {
		const dropdown = this.dropdownEl;
		if (!dropdown) return;
		dropdown.empty();
		dropdown.toggleClass('is-open', true);
		this.dropdownOpen = true;

		const search = query.trim() ? prepareFuzzySearch(query.trim()) : null;
		const matches: ProjectOption[] = [];
		for (const option of this.projects) {
			if (!search) {
				matches.push(option);
				continue;
			}
			const result = search(`${option.label} ${option.path}`);
			if (result) matches.push(option);
		}

		this.visibleOptions = [...matches];

		if (this.highlightedIndex < 0 || this.highlightedIndex >= this.visibleOptions.length) {
			this.highlightedIndex = 0;
		}

		this.visibleOptions.forEach((option, index) => {
			const item = dropdown.createDiv({ cls: 'qcn-project-item' });
			item.toggleClass('selected', option === this.selectedProject);
			item.toggleClass('highlighted', index === this.highlightedIndex);
			const label = this.getProjectDisplayValue(option);
			item.createSpan({
				text: option === this.selectedProject ? `✓ ${label}` : label,
			});
			item.addEventListener('mousedown', (event) => {
				event.preventDefault();
				this.selectProject(option);
			});
		});
	}

	private moveHighlight(direction: number): void {
		if (this.visibleOptions.length === 0) return;
		const count = this.visibleOptions.length;
		this.highlightedIndex = (this.highlightedIndex + direction + count) % count;
		this.renderDropdown(this.projectInput?.value ?? '');
	}

	private confirmHighlighted(): void {
		const option = this.visibleOptions[this.highlightedIndex];
		if (option) this.selectProject(option);
	}

	private selectProject(option: ProjectOption): void {
		this.selectedProject = option;
		if (this.effectiveProjectSelector() === 'listbox') {
			this.renderListbox();
		} else {
			this.closeDropdown();
		}
		this.focusBody();
	}

	private updateTitleFromBody(): void {
		if (this.titleManuallyEdited || !this.titleInput || !this.markdownView) return;
		const datePrefix = this.datePrefix();
		const words = this.deriveWords(this.markdownView.editor.getValue());
		this.titleInput.value = words ? `${datePrefix} ${words}` : `${datePrefix} `;
	}

	private deriveWords(body: string): string {
		for (const rawLine of body.split('\n')) {
			const line = rawLine.trim();
			if (!line) continue;
			if (this.isMarkdownOnlyLine(line)) continue;
			const cleaned = this.stripMarkdown(line).trim();
			if (!cleaned) continue;
			return cleaned.split(/\s+/).slice(0, 4).join(' ');
		}
		return '';
	}

	private isMarkdownOnlyLine(line: string): boolean {
		const embed = /^!\[\[[^\]]*\]\]$/;
		const image = /^!\[[^\]]*\]\([^)]*\)$/;
		const link = /^\[\[[^\]]*\]\]$/;
		const horizontalRule = /^([-*_])\1{2,}$/;
		return embed.test(line) || image.test(line) || link.test(line) || horizontalRule.test(line);
	}

	private stripMarkdown(line: string): string {
		return line
			.replace(/^!\[\[[^\]]*\]\]/, '')
			.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
			.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
			.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/^[\s#>\-*_~`]+/, '')
			.replace(/[*_~`]/g, '')
			.trim();
	}

	private generateFilename(): string {
		let base = this.titleInput?.value.trim() ?? '';
		const datePrefix = this.datePrefix();

		if (base === datePrefix || base === `${datePrefix} ` || !base) {
			const body = this.markdownView?.editor.getValue() ?? '';
			const words = this.deriveWords(body);
			base = words ? `${datePrefix} ${words}` : `${datePrefix} untitled`;
		}

		base = base.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
		return `${base}.md`;
	}

	private datePrefix(): string {
		const date = new Date();
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, '0');
		const day = String(date.getDate()).padStart(2, '0');
		return `${year}-${month}-${day}`;
	}

	private async getUniquePath(folderPath: string, filename: string): Promise<string> {
		let candidate = normalizePath(`${folderPath}/${filename}`);
		let suffix = 2;
		while (this.app.vault.getAbstractFileByPath(candidate)) {
			const nameWithoutExt = filename.replace(/\.md$/, '');
			candidate = normalizePath(`${folderPath}/${nameWithoutExt} ${suffix}.md`);
			suffix++;
		}
		return candidate;
	}

	private async ensureFolderExists(folderPath: string): Promise<void> {
		let currentPath = '';
		for (const segment of normalizePath(folderPath).split('/').filter(Boolean)) {
			currentPath = currentPath ? `${currentPath}/${segment}` : segment;
			const existing = this.app.vault.getAbstractFileByPath(currentPath);
		if (existing instanceof TFolder) continue;
		if (existing) throw new Error(`A file already exists at ${currentPath}`);
		try {
			await this.app.vault.createFolder(currentPath);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (!/already exists/i.test(message)) throw error;
			// Folder was created concurrently or already exists; treat as done.
		}
		}
	}

	private runCustomButton(button: CategorizedNoteModalButton): void {
		try {
			button.onClick(this.getValues());
			if (button.transfersContent) {
				this.draftPromoted = true;
			}
			this.close();
		} catch (error) {
			new Notice(this.errorMessage(error));
		}
	}

	private getValues(): CategorizedNoteValues {
		return {
			details: this.markdownView?.editor.getValue() ?? '',
			title: this.titleInput?.value ?? '',
		};
	}

	private async createNote(target: NoteOpenTarget): Promise<void> {
		const folderPath = this.selectedProject?.path ?? '';
		try {
			await this.ensureFolderExists(folderPath);
			const filename = this.generateFilename();
			const fullPath = await this.getUniquePath(folderPath, filename);

			let content = this.markdownView?.editor.getValue() ?? '';
			if (
				this.shouldAddProjectLinkFirstLine() &&
				this.selectedProject &&
				!this.selectedProject.isInbox
			) {
				content = `[[${this.selectedProject.label}]]\n\n${content}`;
			}
			const file = await this.app.vault.create(fullPath, content);
			this.draftPromoted = true;
			await this.onCreatePersist?.(
				this.pendingDefaultFolder,
				this.pendingDefaultFolder === 'lastSelectedFolder' && this.selectedProject
					? { id: this.selectedProject.id, path: this.selectedProject.path }
					: null,
			);

			// The draft has been promoted to the final note, remove it
			try {
				if (this.draftFile) {
					await this.app.fileManager.trashFile(this.draftFile);
					this.draftFile = null;
				}
			} catch {
				// Ignore draft cleanup errors
			}
			const restoreLeaf = target === 'background' ? this.previousActiveLeaf : null;
			if (target !== 'notice') {
				await this.openInTab(file, target);
			} else {
				const fragment = new DocumentFragment();
				const noticeContent = fragment.createDiv({ cls: 'note-navigator-created-notice' });
				noticeContent.createDiv({ text: `Created: ${fullPath}` });
				const notice = new Notice(fragment, 0);
				const dismissTimeout = window.setTimeout(() => notice.hide(), 5000);
				noticeContent.addEventListener('click', () => {
					window.clearTimeout(dismissTimeout);
					notice.hide();
					void this.openInTab(file, 'foreground');
				});
			}
			this.close();
			// Closing the modal detaches the draft tab, which can pull focus onto
			// the freshly created tab. Hand the foreground back for background creates.
			if (restoreLeaf) {
				this.app.workspace.setActiveLeaf(restoreLeaf, { focus: false });
			}
		} catch (error) {
			new Notice(this.errorMessage(error));
		}
	}

	private async openInTab(file: TFile, target: 'foreground' | 'background'): Promise<void> {
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.openFile(file, { active: target === 'foreground' });
	}

	private errorMessage(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}
}

interface UnsavedChangesModalOptions {
	onSave: () => void;
	onDiscard: () => void;
}

class UnsavedChangesModal extends Modal {
	private options: UnsavedChangesModalOptions;

	constructor(app: App, options: UnsavedChangesModalOptions) {
		super(app);
		this.options = options;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		this.titleEl.setText('Unsaved changes');

		contentEl.createDiv({
			cls: 'modal-description',
			text: 'You have unsaved changes in your categorized note draft.',
		});

		const buttonContainer = contentEl.createDiv({ cls: 'unsaved-changes-buttons' });

		const saveButton = buttonContainer.createEl('button', { cls: 'mod-cta', text: 'Save & close' });
		saveButton.type = 'button';
		saveButton.addEventListener('click', () => {
			this.options.onSave();
			this.close();
		});

		const discardButton = buttonContainer.createEl('button', { text: 'Discard & close' });
		discardButton.type = 'button';
		discardButton.addEventListener('click', () => {
			this.options.onDiscard();
			this.close();
		});

		const cancelButton = buttonContainer.createEl('button', { text: 'Cancel' });
		cancelButton.type = 'button';
		cancelButton.addEventListener('click', () => this.close());
	}
}