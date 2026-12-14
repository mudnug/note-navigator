import { Notice, Plugin, TFile, App, Editor, TFolder, TAbstractFile, Vault, EventRef } from 'obsidian';

import type {
	CategorizedNoteInitialValues,
	CategorizedNoteModalButton,
} from './api';

import { createNoteNavigatorAPI, type NoteNavigatorAPI } from './api';
import { CategorizedNoteModal } from './categorizedNoteModal';

export type WorkspaceWithConfigChange = App['workspace'] & {
	on(name: 'config-change', callback: () => void): EventRef;
	on(name: 'note-navigator:api-ready', callback: (api: NoteNavigatorAPI) => void): EventRef;
	trigger(name: 'note-navigator:api-ready', api: NoteNavigatorAPI): void;
};

import { DeletionHelper } from './deletionHelper';
import { ExternalFileImporter } from './externalFileImporter';
import { FileHelper } from './fileHelper';
import { ProtectedFolderIcons } from './protectedFolderIcons';
import { scrollToEndAndBeyond } from './scrollHelper';
import { DEFAULT_SETTINGS, NoteNavigatorSettings, NoteNavigatorSettingTab } from './settings';
import { StatisticsStorage, StatsKey } from './statisticsStorage';
import { FolderSuggester } from './ui';

export default class NoteNavigator extends Plugin {
	public api: NoteNavigatorAPI = createNoteNavigatorAPI();
	public settings: NoteNavigatorSettings = { ...DEFAULT_SETTINGS };
	declare statisticsStorage: StatisticsStorage;
	private deletionHelper!: DeletionHelper;
	private externalFileImporter!: ExternalFileImporter;
	private fileHelper!: FileHelper;
	private renameTimeout: number | null = null;
	private initializationTimeout: number | null = null;
	private configChangeListenerRegistered = false;
	private fadeObserver: MutationObserver | null = null;
	private protectedFolderIcons!: ProtectedFolderIcons;
	private settingTab!: NoteNavigatorSettingTab;
	private settingsSavePromise: Promise<void> = Promise.resolve();
	private categorizedNoteModal: CategorizedNoteModal | null = null;
	private readonly categorizedNoteModalButtons = new Map<string, CategorizedNoteModalButton>();


	async onload() {
		await this.loadSettings();

		this.statisticsStorage = new StatisticsStorage(this, this.settings.statisticsStorageMode);
		this.fileHelper = new FileHelper(this.app, this.settings);
		this.deletionHelper = new DeletionHelper(this.app, this.settings);
		this.externalFileImporter = new ExternalFileImporter(this.app, this.settings, this.deletionHelper);
		this.protectedFolderIcons = new ProtectedFolderIcons(this);

		this.initializePublicAPI();
		this.register(() => this.categorizedNoteModal?.close());
		this.registerCommands();
		this.settingTab = new NoteNavigatorSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		const appWithSetting = this.app as { setting?: { openTabById?: (tabId: string) => unknown } };
		const settings = appWithSetting.setting;
		if (settings?.openTabById) {
			const openTabById = settings.openTabById.bind(settings);
			settings.openTabById = (tabId: string) => {
				openTabById(tabId);
				if (tabId === 'note-navigator') {
					this.statisticsStorage.increment(StatsKey.SettingViews);
					void this.saveSettings();
				}
			};
		}
		this.initializationTimeout = window.setTimeout(() => {
			this.initializationTimeout = null;
			this.applyAttachmentFade();
			this.applyProtectedFolderIcons();
		}, 100);

		if (!this.configChangeListenerRegistered) {
			this.configChangeListenerRegistered = true;
			this.registerEvent((this.app.workspace as WorkspaceWithConfigChange).on('config-change', () => {
				this.updateAttachmentFolderFade();
			}));
		}

		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			void this.protectedFolderIcons.handleRename(file, oldPath);
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			void this.protectedFolderIcons.handleDelete(file);
		}));
	}

	async loadSettings() {
		try {
			await this.settingsSavePromise;
			const data: unknown = await this.loadData();
			Object.assign(this.settings, DEFAULT_SETTINGS, data as Partial<NoteNavigatorSettings>);
			await this.statisticsStorage?.setMode(this.settings.statisticsStorageMode, false);
		} catch {
			// "Note Navigator" is the proper name of the plugin and must retain its capitalization
			new Notice('Error loading Note Navigator plugin settings. Using defaults.');
		}
	}
	
	async saveSettings(throwOnError = false) {
		const savePromise = this.settingsSavePromise.then(async () => {
			try {
				await this.saveData(this.settings);
			} catch (error) {
				// "Note Navigator" is the proper name of the plugin and must retain its capitalization
				new Notice('Error saving Note Navigator plugin settings.');
				if (throwOnError) throw error;
			}
		});
		this.settingsSavePromise = savePromise.catch(() => { });
		await savePromise;
	}

	updateAttachmentFolderFade() {
		try {
			this.applyAttachmentFade();
		} catch (error) {
			console.error('[Note Navigator] Failed to update attachment folder fade:', error);
		}
	}

	applyAttachmentFade() {
		if (this.fadeObserver) {
			this.fadeObserver.disconnect();
			this.fadeObserver = null;
		}

		this.clearAttachmentFade();

		if (!this.settings.fadeAttachmentFolders) {
			return;
		}

		const attachmentPath = this.getAttachmentFolderPath();
		if (!attachmentPath || attachmentPath === "." || attachmentPath === "./") {
			return;
		}

		const isAttachmentFolder = (title: Element): boolean => {
			const folderPath = title.getAttribute('data-path') ?? '';
			return folderPath === attachmentPath || folderPath.endsWith(`/${attachmentPath}`);
		};

		const titles = Array.from(activeDocument.querySelectorAll('.nav-folder-title'))
			.filter(isAttachmentFolder);
		titles.forEach(title => {
			const folder = title.closest('.nav-folder');
			if (folder) folder.addClass('note-navigator-fade');
		});

		this.fadeObserver = new MutationObserver(() => {
			const matchingTitles = Array.from(activeDocument.querySelectorAll('.nav-folder-title'))
				.filter(isAttachmentFolder);
			matchingTitles.forEach(title => {
				const folder = title.closest('.nav-folder');
				if (folder && !folder.hasClass('note-navigator-fade')) {
					folder.addClass('note-navigator-fade');
				}
			});
		});

		this.fadeObserver.observe(activeDocument.body, {
			attributeFilter: ['data-path'],
			attributes: true,
			childList: true,
			subtree: true,
		});
	}

	applyProtectedFolderIcons(): void {
		this.protectedFolderIcons.apply();
	}

	refreshSettingsTab(): void {
		if (this.settingTab.containerEl.isConnected) this.settingTab.refreshSettingDefinitions();
	}

	onunload() {
		if (this.renameTimeout) {
			window.clearTimeout(this.renameTimeout);
		}

		if (this.initializationTimeout !== null) {
			window.clearTimeout(this.initializationTimeout);
			this.initializationTimeout = null;
		}

		try {
			this.clearAttachmentFade();
			this.fadeObserver?.disconnect();
			this.fadeObserver = null;
		} catch (error) {
			console.error('[Note Navigator] Failed to cleanup attachment folder fade:', error);
		}

		try {
			this.protectedFolderIcons.disconnect();
		} catch (error) {
			console.error('[Note Navigator] Failed to cleanup protected folder icons:', error);
		}
	}

	private getVaultConfig(key: string): unknown {
		return (this.app.vault as Vault & { getConfig: (key: string) => unknown }).getConfig(key);
	}

	private getAttachmentFolderPath(): string {
		const configValue = this.getVaultConfig("attachmentFolderPath");
		return typeof configValue === "string" ? configValue.replace(/^\.\//, '').replace(/\/+$/, '') : "";
	}

	private clearAttachmentFade(): void {
		activeDocument.querySelectorAll('.nav-folder.note-navigator-fade').forEach(el => {
			el.removeClass('note-navigator-fade');
		});
	}

	private registerCommands() {
		const commands = [
			{
				callback: () => this.openCategorizedNoteModal(),
				id: 'add-categorized-note',
				name: 'Categorized note',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (activeFile) {
						if (!checking) void this.deleteCurrentFileAndNavigate();
						return true;
					}
					return false;
				},
				id: 'delete-and-navigate',
				name: 'Delete current file and navigate to next note',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (activeFile) {
						if (!checking) {
							void this.navigateFile("next").catch(error => {
								const msg = error instanceof Error ? error.message : String(error);
								new Notice(`Error navigating to next file: ${msg}`);
							});
						}
						return true;
					}
					return false;
				},
				id: 'navigate-next-file',
				name: 'Navigate to next file',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (activeFile) {
						if (!checking) {
							void this.navigateFile("prev").catch(error => {
								const msg = error instanceof Error ? error.message : String(error);
								new Notice(`Error navigating to previous file: ${msg}`);
							});
						}
						return true;
					}
					return false;
				},
				id: 'navigate-previous-file',
				name: 'Navigate to previous file',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (activeFile) {
						if (!checking) void this.outputDebugMessages();
						return true;
					}
					return false;
				},
				id: 'log-debugging-messages',
				name: 'Copy Debug information to clipboard',
			},
			{
				editorCallback: (editor: Editor) => {
					scrollToEndAndBeyond(editor);
				},
				id: 'navigate-scroll-to-end-and-beyond',
				name: 'Scroll past end of note',
			},
			{
				checkCallback: (checking: boolean) => {
				const activeFile = this.app.workspace.getActiveFile();
				if (activeFile) {
					if (!checking) void this.moveAndNavigate();
					return true;
				}
				return false;
				},
				id: 'move-and-navigate',
				name: 'Move current file or import an external file',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (activeFile && activeFile.parent) {
						if (!checking) void this.renameParentFolder();
						return true;
					}
					return false;
				},
				id: 'rename-parent-folder',
				name: 'Rename parent folder of current note',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (activeFile && activeFile.parent) {
						if (!checking) void this.moveParentFolderAndNavigate();
						return true;
					}
					return false;
				},
				id: 'move-parent-folder-and-navigate',
				name: 'Move parent folder and navigate to next note',
			},
			{
				checkCallback: (checking: boolean) => {
					const activeFile = this.app.workspace.getActiveFile();
					if (this.settings.removeEmptyFolders && (activeFile?.parent || this.getSelectedFolder())) {
						if (!checking) void this.addFolderToProtectedFolders();
						return true;
					}
					return false;
				},
				id: 'add-folder-to-protected',
				name: 'Add parent or selected folder to protected folders',
			},
		];

		for (const cmd of commands) {
			this.addCommand(cmd);
		}
	}
	private getSelectedFolder(): TFolder | null {
		const leaf = this.app.workspace.getLeavesOfType('file-explorer')[0];
		const view = leaf?.view as { getSelectedItems?: () => TAbstractFile[] } | undefined;
		const items = view?.getSelectedItems?.();
		const folder = items?.find(item => item instanceof TFolder);
		return folder instanceof TFolder ? folder : null;
	}

	private async addFolderToProtectedFolders() {
		const activeFile = this.app.workspace.getActiveFile();
		const folder = this.getSelectedFolder() ?? activeFile?.parent;
		if (!folder) {
			new Notice('No folder found to protect.');
			return;
		}
		const path = folder.path;
		const isProtected = this.settings.protectedFolders.some((entry) => entry.path === path);
		if (isProtected) {
			new Notice('Folder is already protected.');
			return;
		}
		this.settings.protectedFolders.push({ path, recursive: true });
		await this.saveSettings();
		this.applyProtectedFolderIcons();
		this.refreshSettingsTab();
		new Notice(`Protected folder added: ${path || '/'}`);
	}

	private async deleteCurrentFileAndNavigate() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) {
			new Notice('A file must be open in the active editor.');
			return;
		}

		try {
			const [attachments, orphanedFolders] = await this.deletionHelper.prepareForDeletion(activeFile);

			if (this.settings.showConfirmationPrompt) {
				const confirmed = await this.deletionHelper.confirmDeletion(activeFile, attachments, orphanedFolders);
				if (!confirmed) return;
			}

			if (this.settings.navigateOnDelete) {
				try {
					await this.navigateFile("next");
				} catch (error) {
					const msg = error instanceof Error ? error.message : String(error);
					new Notice(`Error navigating after deletion: ${msg}`);
				}
			}

			const deletionTargets: (TFile | TFolder)[] = [activeFile];
			if (this.settings.removeOrphanAttachments) deletionTargets.push(...attachments);
			if (this.settings.removeEmptyFolders) {
				deletionTargets.push(...Array.from(orphanedFolders).filter(folder => !this.deletionHelper.isProtectedOrContainsProtected(folder)));
			}
			const deletedItems = await this.deletionHelper.deleteBatch(deletionTargets, 200);
			this.statisticsStorage.increment(StatsKey.DeletedFiles, deletedItems.includes(activeFile) ? 1 : 0);
			this.statisticsStorage.increment(StatsKey.DeletedAttachments, deletedItems.filter(item => item instanceof TFile && item !== activeFile).length);
			this.statisticsStorage.increment(StatsKey.DeletedFolders, deletedItems.filter(item => item instanceof TFolder).length);
			await this.saveSettings();
		} catch {
			new Notice('An error occurred while navigating or deleting the file.');
		}
	}

	private async navigateFile(direction: "next" | "prev") {
		try {
			this.statisticsStorage.increment(StatsKey.FilesNavigated);
			await this.saveSettings();
			await this.fileHelper.navigateFile(direction, this.settings.navigationScope);
		} catch (error) {
			const msg = error instanceof Error ? error.message : String(error);
			new Notice(`Error navigating to ${direction} file: ${msg}`);
		}
	}

	private async moveAndNavigate() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) {
			new Notice('A file must be open in the active editor.');
			return;
		}
		if (this.externalFileImporter.isOutsideVault(activeFile)) {
			await this.externalFileImporter.importFile(activeFile);
			return;
		}
		const originalParentFolder = activeFile.parent;
		const nextFile = this.fileHelper.getAdjacentFile(activeFile, "next", this.settings.navigationScope);
		const folders = [
			this.app.vault.getRoot(),
			...this.app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder)
		].filter((folder, index, allFolders) => folder !== originalParentFolder && allFolders.indexOf(folder) === index);

		const modal = new FolderSuggester(this.app, folders);
		modal.onSelect = async (destination: TFolder) => {
			const newPath = destination.path ? `${destination.path}/${activeFile.name}` : activeFile.name;
			try {
				await this.app.fileManager.renameFile(activeFile, newPath);
				new Notice(`Successfully moved ${activeFile.name} to ${destination.path || '/'}`, 2800);

				if (originalParentFolder) {
					await this.checkAndCleanupEmptyParentFolder(originalParentFolder);
				}

				if (nextFile) {
					const fileToOpen = this.app.vault.getAbstractFileByPath(nextFile.path);
					if (fileToOpen instanceof TFile) {
						await this.app.workspace.getLeaf().openFile(fileToOpen);
						this.statisticsStorage.increment(StatsKey.FilesNavigated);
						await this.saveSettings();
					}
				}
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				new Notice(`Error moving file: ${message}`);
			}
		};
		modal.open();
	}

	/* The following console log messages are specifically requested by the user here */
	private async outputDebugMessages() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) {
			new Notice('No active file to debug.');
			return;
		}

		if (!this.settings.enableDebugLogging) {
			new Notice('Debug logging is disabled. Enable it in settings to see more debug information.');
			return;
		}

		let debugText = 'Note Navigator Debug Information\n';
		debugText += `Current file: ${activeFile.path}\n`;
		debugText += `Current folder: ${activeFile.parent?.path ?? 'none'}\n`;
		const registeredFile = this.app.vault.getAbstractFileByPath(activeFile.path);
		debugText += `File registered in vault: ${registeredFile === activeFile}\n`;
		const adapter = this.app.vault.adapter as typeof this.app.vault.adapter & {
			getBasePath?: () => string;
			getFullPath?: (path: string) => string;
		};
		debugText += `Vault adapter: ${adapter.constructor.name}\n`;
		debugText += `Vault base path: ${typeof adapter.getBasePath === 'function' ? adapter.getBasePath() : 'unavailable'}\n`;
		debugText += `Resolved file path: ${typeof adapter.getFullPath === 'function' ? adapter.getFullPath(activeFile.path) : 'unavailable'}\n`;
		debugText += `Settings - removeEmptyFolders: ${this.settings.removeEmptyFolders}\n`;
		debugText += `Settings - parentDirectoryDepth: ${this.settings.maxDirectoryDeleteTraversal}\n`;

		const fileExplorerLeaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
		let sortOrder = "alphabetical";
		if (fileExplorerLeaf && fileExplorerLeaf.view) {
			const state = fileExplorerLeaf.view.getState();
			sortOrder = typeof state.sortOrder === 'string' ? state.sortOrder : "alphabetical";
		}
		debugText += `Current sort order: ${sortOrder}\n`;

		const deletionMethod = this.getVaultConfig("trashOption");
		const friendlyDeletionMethod: Record<string, string> = {
			"local": "Move to obsidian trash (.trash folder)",
			"none": "Permanently delete",
			"system": "Move to system trash",
		};
		const methodLabel = friendlyDeletionMethod[deletionMethod as string] || "Unknown";
		debugText += `Current file deletion method: ${methodLabel}\n`;

		const folderFiles = activeFile.parent?.children.filter((child): child is TFile => child instanceof TFile) ?? [];
		const sortedFiles = this.fileHelper.sortFiles(folderFiles);
		debugText += 'Sorted files in the current folder:\n';
		sortedFiles.forEach(file => {
			debugText += `  - ${file.path}\n`;
		});

		try {
			await navigator.clipboard.writeText(debugText);
			new Notice('Debug information copied to clipboard.');
		} catch {
			new Notice('Failed to copy debug information to clipboard.');
		}
	}

	private async renameParentFolder() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile || !activeFile.parent) {
			new Notice('No active file or parent folder found.');
			return;
		}
		const parentFolder = activeFile.parent;

// Reveal the parent folder in the file explorer before showing the rename prompt
		const fileExplorerLeaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
		if (fileExplorerLeaf && fileExplorerLeaf.view) {
			(fileExplorerLeaf.view as unknown as { revealInFolder: (f: TFolder) => void }).revealInFolder(parentFolder);
		}

		if (typeof (this.app as unknown as { fileManager: { promptForFileRename: (f: TFolder) => void } }).fileManager?.promptForFileRename === "function") {
			(this.app as unknown as { fileManager: { promptForFileRename: (f: TFolder) => void } }).fileManager.promptForFileRename(parentFolder);
			// Clear any existing timeout before setting a new one
			if (this.renameTimeout) {
				window.clearTimeout(this.renameTimeout);
			}
			this.renameTimeout = window.setTimeout(() => {
				const textarea: HTMLTextAreaElement | null =
					activeDocument.querySelector('.rename-textarea');
				if (textarea) {
					if (textarea.value === "undefined") {
						textarea.value = parentFolder.name;
					}
					textarea.focus();
					textarea.select();
				}
				const header: HTMLElement | null = activeDocument.querySelector('.modal.mod-file-rename .modal-header .modal-title');
				if (header && header.textContent?.trim() === "File name") {
					header.textContent = "Rename folder";
				}
			}, 100);
		}
	}

	private async checkAndCleanupEmptyParentFolder(parentFolder: TFolder): Promise<void> {
		if (this.settings.removeEmptyFolders && this.fileHelper.isFolderCurrentlyEmpty(parentFolder) && !this.deletionHelper.isProtectedOrContainsProtected(parentFolder)) {
			if (this.settings.showConfirmationPrompt) {
				const confirmed = await this.deletionHelper.confirmDeletionForEmptyFolder(parentFolder);
				if (!confirmed) return;
			}

			const deleted = await this.deletionHelper.safeDelete(parentFolder, `Empty folder deleted after move`, 0);
			if (deleted) {
				this.statisticsStorage.increment(StatsKey.DeletedFolders);
				await this.saveSettings();
			}
		}
	}

	private async moveParentFolderAndNavigate() {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile || !activeFile.parent) {
			new Notice('No active file or parent folder found.');
			return;
		}
		const parentFolder = activeFile.parent;
		if (this.deletionHelper.isProtectedOrContainsProtected(parentFolder)) {
			new Notice('This folder cannot be moved because it or a nested folder is protected.');
			return;
		}

		const isDescendant = (folder: TFolder, parent: TFolder): boolean => {
			let current: TFolder | null = folder.parent;
			while (current) {
				if (current === parent) {
					return true;
				}
				current = current.parent;
			}
			return false;
		};

		const currentParent = parentFolder.parent;
		const allFolders = [
			this.app.vault.getRoot(),
			...this.app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder)
		].filter((folder, index, folders) =>
			folder !== parentFolder &&
			folder !== currentParent &&
			!isDescendant(folder, parentFolder) &&
			folders.indexOf(folder) === index
		);

		const modal = new FolderSuggester(this.app, allFolders);
		modal.onSelect = async (destination: TFolder) => {
			// Get the files in the folder before moving, so we can identify the next file
			const folderFiles = parentFolder.children.filter((child): child is TFile => child instanceof TFile);
			const sortedFiles = this.fileHelper.sortFiles(folderFiles);
			let nextFile: TFile | null = null;
			if (sortedFiles.length > 0) {
				const boundaryFile = sortedFiles[sortedFiles.length - 1];
				nextFile = this.fileHelper.getAdjacentFile(boundaryFile, "next", this.settings.navigationScope);
			}

			const newPath = destination.path ? `${destination.path}/${parentFolder.name}` : parentFolder.name;
			try {
				await this.app.fileManager.renameFile(parentFolder, newPath);
				new Notice(`Successfully moved ${parentFolder.name} to ${destination.name}`, 2800);

				// Check if the old parent folder is now empty and clean it up if needed
				if (parentFolder.parent instanceof TFolder) {
					await this.checkAndCleanupEmptyParentFolder(parentFolder.parent);
				}

				// Reveal and select the moved folder
				const fileExplorerLeaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
				if (fileExplorerLeaf && fileExplorerLeaf.view) {
					(fileExplorerLeaf.view as unknown as { revealInFolder: (f: TFolder) => void }).revealInFolder(parentFolder);
					if (typeof (fileExplorerLeaf.view as unknown as { selectFile?: (f: TFolder) => void }).selectFile === "function") {
						(fileExplorerLeaf.view as unknown as { selectFile: (f: TFolder) => void }).selectFile(parentFolder);
					}
				}

				// Now open the previously calculated next file
				if (nextFile) {
					await this.app.workspace.getLeaf().openFile(nextFile);
					this.statisticsStorage.increment(StatsKey.FilesNavigated);
					await this.saveSettings();
				}
			} catch (e) {
				const msg = e instanceof Error ? e.toString() : String(e);
				new Notice(`Error: ${msg}`);
			}
		};
		modal.open();
	}

	private openCategorizedNoteModal(initialValues?: CategorizedNoteInitialValues): void {
		if (this.categorizedNoteModal) {
			this.categorizedNoteModal.focusBody();
			return;
		}

		const modal = new CategorizedNoteModal(
			this.app,
			() => {
				if (this.categorizedNoteModal === modal) this.categorizedNoteModal = null;
			},
			this.settings.projectsFolder,
			this.settings.inboxFolder,
			initialValues,
			[...this.categorizedNoteModalButtons.values()],
			() => this.shouldAddProjectLinkFirstLine(),
			this.settings.categorizedNoteProjectSelector,
			this.settings.categorizedNoteDefaultFolder,
			this.settings.categorizedNoteLastSelectedFolder,
			async (defaultFolder, lastSelected) => {
				this.settings.categorizedNoteDefaultFolder = defaultFolder;
				if (lastSelected) this.settings.categorizedNoteLastSelectedFolder = lastSelected;
				await this.saveSettings();
				this.refreshSettingsTab();
			},
			this.settings.categorizedNoteFallbackFolder,
		);
		this.categorizedNoteModal = modal;
		modal.open();
	}

	private initializePublicAPI(): void {
		this.api.openCategorizedNoteModal = (initialValues) => this.openCategorizedNoteModal(initialValues);
		this.api.openNextNoteInActiveFolder = () => this.openAdjacentNoteInActiveFolder("next");
		this.api.openPreviousNoteInActiveFolder = () => this.openAdjacentNoteInActiveFolder("prev");
		this.api.registerCategorizedNoteModalButton = (button) => this.registerCategorizedNoteModalButton(button);
		this.register(() => {
			this.api.openCategorizedNoteModal = () => {
				throw new Error('Note Navigator API is not initialized.');
			};
			this.api.openNextNoteInActiveFolder = async () => {
				throw new Error('Note Navigator API is not initialized.');
			};
			this.api.openPreviousNoteInActiveFolder = async () => {
				throw new Error('Note Navigator API is not initialized.');
			};
			this.api.registerCategorizedNoteModalButton = () => {
				throw new Error('Note Navigator API is not initialized.');
			};
		});
		(this.app.workspace as WorkspaceWithConfigChange).trigger('note-navigator:api-ready', this.api);
	}

	private async openAdjacentNoteInActiveFolder(direction: "next" | "prev"): Promise<TFile | null> {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) return null;

		const target = this.fileHelper.getAdjacentFileInFolder(activeFile, direction);
		if (!target) return null;

		await this.app.workspace.getLeaf().openFile(target);
		return target;
	}

	private registerCategorizedNoteModalButton(button: CategorizedNoteModalButton): () => void {
		if (!button.id.trim() || !button.text.trim()) {
			throw new Error('Categorized note modal buttons require an id and label.');
		}
		if (this.categorizedNoteModalButtons.has(button.id)) {
			throw new Error(`A categorized note modal button is already registered with id "${button.id}".`);
		}

		this.categorizedNoteModalButtons.set(button.id, button);
		return () => {
			if (this.categorizedNoteModalButtons.get(button.id) === button) {
				this.categorizedNoteModalButtons.delete(button.id);
			}
		};
	}

	private shouldAddProjectLinkFirstLine(): boolean {
		const pluginManager = (this.app as unknown as {
			plugins?: { getPlugin(id: string): { api?: unknown } | null };
		}).plugins;
		const api = pluginManager?.getPlugin('note-cleaner')?.api;
		if (!api || typeof api !== 'object') return false;
		const candidate = api as { apiVersion?: unknown; shouldAddProjectLinkFirstLine?: unknown };
		if (candidate.apiVersion !== 1 || typeof candidate.shouldAddProjectLinkFirstLine !== 'function') return false;
		return (candidate.shouldAddProjectLinkFirstLine as () => boolean)();
	}

}

