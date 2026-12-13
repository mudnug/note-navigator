import { App, Setting, type SettingDefinitionItem, SuggestModal, TFolder } from 'obsidian';
import { PluginSettingTab, SettingPage } from 'obsidian';

import NoteNavigator from './main';
import { StatsKey, type StatisticsStorageMode } from './statisticsStorage';

export type CategorizedNoteDefaultFolder = 'currentFolder' | 'inbox' | 'lastSelectedFolder' | 'preferCurrentProject';

export type CategorizedNoteFallbackFolder = 'currentFolder' | 'inbox';

export interface CategorizedNoteLastSelectedFolder {
	id: string;
	path: string;
}

export interface NoteNavigatorSettings {
	categorizedNoteDefaultFolder: CategorizedNoteDefaultFolder;
	categorizedNoteFallbackFolder: CategorizedNoteFallbackFolder;
	categorizedNoteLastSelectedFolder: CategorizedNoteLastSelectedFolder | null;
	categorizedNoteProjectSelector: 'dropdown' | 'listbox';
	enableDebugLogging: boolean;
	fadeAttachmentFolders: boolean;
	inboxFolder: string;
	maxDirectoryDeleteTraversal: number;
	navigateOnDelete: boolean;
	navigationScope: 'entireVault' | 'activeFolder';
	numberOfDeletedAttachments: number;
	numberOfDeletedFiles: number;
	numberOfDeletedFolders: number;
	numberOfFilesNavigated: number;
	numberOfSettingViews: number;
	projectsFolder: string;
	protectedFolders: { path: string; recursive: boolean }[];
	removeEmptyFolders: boolean;
	removeOrphanAttachments: boolean;
	showConfirmationPrompt: boolean;
	showDeleteNotice: boolean;
	showProtectedFolderIcons: boolean;
	statisticsStorageMode: StatisticsStorageMode;
}

export const DEFAULT_SETTINGS: NoteNavigatorSettings = {
	categorizedNoteDefaultFolder: 'currentFolder',
	categorizedNoteFallbackFolder: 'currentFolder',
	categorizedNoteLastSelectedFolder: null,
	categorizedNoteProjectSelector: 'dropdown',
	enableDebugLogging: false,
	fadeAttachmentFolders: false,
	inboxFolder: '00 📥 Inbox/Quicknote',
	maxDirectoryDeleteTraversal: 3,
	navigateOnDelete: true,
	navigationScope: 'entireVault',
	numberOfDeletedAttachments: 0,
	numberOfDeletedFiles: 0,
	numberOfDeletedFolders: 0,
	numberOfFilesNavigated: 0,
	numberOfSettingViews: 0,
	projectsFolder: '01 🚀 Project',
	protectedFolders: [],
	removeEmptyFolders: true,
	removeOrphanAttachments: true,
	showConfirmationPrompt: true,
	showDeleteNotice: true,
	showProtectedFolderIcons: true,
	statisticsStorageMode: 'pluginStorage',
}

const SettingPageBase = SettingPage;

export class NoteNavigatorSettingTab extends PluginSettingTab {
	plugin: NoteNavigator;

	constructor(app: App, plugin: NoteNavigator) {
		super(app, plugin);
		this.plugin = plugin;
	}

	formatToSentenceCase(input: string): string {
		return input
			.replace(/numberOf/, '')
			.replace(/([A-Z])/g, ' $1')
			.toLowerCase()
			.replace(/^\s*\w/, (str: string) => str.toUpperCase())
			.trim();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				heading: 'Navigation',
				items: [
					{
						control: {
							key: 'navigationScope',
							options: {
								activeFolder: 'Active folder',
								entireVault: 'Entire vault',
							},
							type: 'dropdown',
						},
						desc: 'Navigate from one folder to another or stay within the active folder.',
						name: 'Scope',
					},
				],
				type: 'group',
			},
			{
				heading: 'File explorer',
				items: [
					{
						control: {
							key: 'fadeAttachmentFolders',
							type: 'toggle',
						},
						desc: 'Make the attachment folder less noticeable in the file explorer.',
						name: 'Fade attachment folders',
					},
					{
						control: {
							key: 'showProtectedFolderIcons',
							type: 'toggle',
						},
						desc: 'Show a padlock icon next to protected folders in the file explorer (and Notebook Navigator if installed).',
						name: 'Show protected folder icons',
					},
				],
				type: 'group',
			},
			{
				heading: 'Deletion',
				items: [
					{
						control: {
							key: 'removeOrphanAttachments',
							type: 'toggle',
						},
						desc: 'Automatically delete unreferenced attachments when their associated note is deleted.',
						name: 'Remove orphan attachments',
					},
					{
						control: {
							key: 'navigateOnDelete',
							type: 'toggle',
						},
						desc: 'Automatically navigate to the next file in sort order of the file-explorer after deletion. Disable to use Obsidian\'s default behavior.',
						name: 'Auto-navigate after deletion',
					},
					{
						control: {
							key: 'removeEmptyFolders',
							type: 'toggle',
						},
						desc: 'Automatically delete folders that become empty after deleting notes or attachments.',
						name: 'Remove empty folders',
					},
					{
						control: {
							defaultValue: 3,
							key: 'maxDirectoryDeleteTraversal',
							max: 10,
							min: 1,
							step: 1,
							type: 'number',
						},
						desc: 'Number of parent directories to traverse when looking for empty folders to delete (1-10).',
						name: 'Parent directory traversal depth',
						visible: () => this.plugin.settings.removeEmptyFolders,
					},
				],
				type: 'group',
			},
			{
				heading: 'Protected folders',
				items: [
					{
						desc: "Keep selected folders when they become empty. Enable 'Protect subfolders' to protect the entire folder tree. Files inside can still be deleted.",
						name: '',
					},
					{
						desc: 'These folders will not removed during automatic empty-folder cleanup.',
						name: 'Add folder',
						render: (setting) => {
							setting.addButton(button => button.setButtonText('Add folder').onClick(() => {
								const modal = new FolderPickerSuggester(this.app, (folder) => {
									const path = folder.path;
									const isProtected = (value: string) => this.plugin.settings.protectedFolders.some((entry) => {
										if (entry.path === value) return true;
										if (entry.recursive) {
											if (entry.path === '') return value !== '';
											return value.startsWith(entry.path + '/');
										}
										return false;
									});
 									if (isProtected(path)) return;
 									this.plugin.settings.protectedFolders.push({ path, recursive: true });
 									void this.plugin.saveSettings().then(() => {
 										super.update();
 										this.plugin.applyProtectedFolderIcons();
 									});
								}, (path) => this.plugin.settings.protectedFolders.some((entry) => {
									if (entry.path === path) return true;
									if (entry.recursive) {
										if (entry.path === '') return path !== '';
										return path.startsWith(entry.path + '/');
									}
									return false;
								}));
								modal.open();
							}));
						},
					},
					...this.plugin.settings.protectedFolders.map((entry) => ({
						name: entry.path,
						render: (setting: Setting) => {
							setting.setName(entry.path);
							setting.settingEl.addClass('note-navigator-protected-folder-item');
							setting.controlEl.createSpan({ cls: 'note-navigator-protected-subfolders-label', text: 'Protect subfolders: ' });
							setting.addToggle(toggle => toggle
								.setValue(entry.recursive)
								.onChange(async (value) => {
									entry.recursive = value;
									await this.plugin.saveSettings();
									this.plugin.applyProtectedFolderIcons();
								}));
 							setting.addButton(button => button.setButtonText('Remove protection').onClick(async () => {
 								this.plugin.settings.protectedFolders = this.plugin.settings.protectedFolders.filter(e => e !== entry);
 								await this.plugin.saveSettings();
 								super.update();
 								this.plugin.applyProtectedFolderIcons();
 							}));
						},
					})),
				],
				type: 'group',
				visible: () => this.plugin.settings.removeEmptyFolders,
			},
			{
				heading: 'Prompts',
				items: [
					{
						control: {
							key: 'showConfirmationPrompt',
							type: 'toggle',
						},
						desc: 'Show a confirmation dialog before deleting files or folders.',
						name: 'Show confirmation',
					},
					{
						control: {
							key: 'showDeleteNotice',
							type: 'toggle',
						},
						desc: 'Display a notification for each deleted file or folder.',
						name: 'Show notice',
					},
					{
						control: {
							key: 'enableDebugLogging',
							type: 'toggle',
						},
						desc: 'Enable verbose console logging for debugging purposes.',
						name: 'Enable debug logging',
					},
				],
				type: 'group',
			},
			{
				heading: 'Categorized notes',
				items: [
					{
						control: {
							includeRoot: true,
							key: 'projectsFolder',
							placeholder: 'Choose a projects folder',
							type: 'folder',
						},
						desc: 'Folder containing project folders used by the categorized note command.',
						name: 'Projects folder',
					},
					{
						control: {
							includeRoot: true,
							key: 'inboxFolder',
							placeholder: 'Choose an inbox folder',
							type: 'folder',
						},
						desc: 'Folder used for inbox notes and temporary drafts.',
						name: 'Inbox folder',
					},
					{
						control: {
							key: 'categorizedNoteProjectSelector',
							options: {
								dropdown: 'Dropdown (searchable)',
								listbox: 'List box (shows multiple items)',
							},
							type: 'dropdown',
						},
						desc: 'Choose how to select the project folder. Dropdown is searchable; list box shows multiple items at once.',
						name: 'Project selector',
					},
					{
						control: {
							key: 'categorizedNoteDefaultFolder',
							options: {
								currentFolder: 'Current folder',
								inbox: 'Inbox',
								lastSelectedFolder: 'Last selected folder',
								preferCurrentProject: 'Prefer current project',
							},
							type: 'dropdown',
						},
						desc: 'Choose which folder is preselected in the categorized note modal.',
						name: 'Default folder',
					},
					{
						control: {
							key: 'categorizedNoteFallbackFolder',
							options: {
								currentFolder: 'Current folder',
								inbox: 'Inbox',
							},
							type: 'dropdown',
						},
						desc: this.plugin.settings.categorizedNoteDefaultFolder === 'preferCurrentProject'
							? 'Used instead of Prefer current project when the active note is not inside a project folder.'
							: 'Used instead of Last selected folder when no folder is stored or it no longer exists.',
						name: 'Fallback folder',
						visible: () => this.plugin.settings.categorizedNoteDefaultFolder === 'lastSelectedFolder'
							|| this.plugin.settings.categorizedNoteDefaultFolder === 'preferCurrentProject',
					},
				],
				type: 'group',
			},

			{
				heading: 'Welcome',
				items: [
					{
						action: () => {
							const setting = (this.app as unknown as { setting: unknown }).setting;
							const tab = (setting as { openTabById?: (id: string) => { setQuery?: (q: string) => void } | undefined }).openTabById?.('hotkeys');
							if (typeof tab?.setQuery === 'function') {
								tab.setQuery(this.plugin.manifest.id);
							}
						},
						desc: 'Assign hotkeys to the plugin commands for easier use.',
						name: 'Configure hotkeys',
					},
				],
				type: 'group',
			},
			{
				desc: 'View and manage plugin statistics.',
				name: 'Statistics',
				page: () => new StatisticsPage(this),
				type: 'page',
			},
			{
				items: [
					{
						desc: createFragment((el: DocumentFragment) => {
							el.append("Share your feedback about this plugin on ");
							const feedbackLink = el.createEl('a', { href: 'https://github.com/mudnug/note-navigator', text: 'GitHub' });
							feedbackLink.setAttr('target', '_blank');
							feedbackLink.setAttr('rel', 'noopener noreferrer');
							feedbackLink.addClass('note-navigator-feedback-link');
							el.append(feedbackLink, ", or ");
							const supportLink = el.createEl('a', { href: 'https://buymeacoffee.com/softwarefriend', text: 'Support the developer' });
							supportLink.setAttr('target', '_blank');
							supportLink.setAttr('rel', 'noopener noreferrer');
							supportLink.addClass('custom-support-link');
							el.append(supportLink);
							el.append(".");
						}),
						name: 'Support',
						searchable: false,
					},
				],
				type: 'group',
			},
		];
	}

	getControlValue(key: string): unknown {
		if (key === 'statisticsStorageMode') {
			return this.plugin.statisticsStorage.getMode();
		}
		return super.getControlValue(key);
	}

	refreshSettingDefinitions(): void {
		super.update();
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === 'statisticsStorageMode') {
			await this.plugin.statisticsStorage.setMode(value as StatisticsStorageMode);
			this.plugin.settings.statisticsStorageMode = value as StatisticsStorageMode;
			return this.plugin.saveSettings();
		}
		const result = super.setControlValue(key, value);
		if (key === 'fadeAttachmentFolders') {
			this.plugin.applyAttachmentFade();
		}
		if (key === 'showProtectedFolderIcons') {
			this.plugin.applyProtectedFolderIcons();
		}
		if (key === 'removeEmptyFolders') {
			this.refreshDomState();
		}
		if (key === 'categorizedNoteDefaultFolder') {
			super.update();
		}
		return result;
	}

	update(): void {
		this.plugin.loadSettings().then(() => {
			return this.plugin.statisticsStorage.setMode(this.plugin.settings.statisticsStorageMode, false);
		}).then(() => {
			this.plugin.statisticsStorage.increment(StatsKey.SettingViews);
			return this.plugin.saveSettings();
		}).then(() => {
			super.update();
		}).catch((e) => {
			console.error('[Note Navigator] Error in settings update:', e);
			super.update();
		});
	}
}

class StatisticsPage extends SettingPageBase {
	private tab: NoteNavigatorSettingTab;

	constructor(tab: NoteNavigatorSettingTab) {
		super();
		this.tab = tab;
		this.title = 'Statistics';
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Storage mode')
			.setDesc('Choose where statistics are stored.')
			.addDropdown(dropdown => {
				dropdown
					.addOption('pluginStorage', 'Sync across devices (plugin storage)')
					.addOption('browserStorage', 'This device only (browser storage)')
					.setValue(this.tab.plugin.statisticsStorage.getMode())
					.onChange(async (value) => {
						await this.tab.plugin.statisticsStorage.setMode(value as StatisticsStorageMode);
						this.tab.plugin.settings.statisticsStorageMode = value as StatisticsStorageMode;
						await this.tab.plugin.saveSettings();
						this.display();
					});
			});

		new Setting(containerEl)
			.setName('Reset statistics')
			.setDesc('Reset all counters for deleted files, folders, and navigations.')
			.addButton(button => button
				.setButtonText('Reset')
				.onClick(async () => {
					this.tab.plugin.statisticsStorage.reset();
					this.display();
				}));

		const stats = this.tab.plugin.statisticsStorage.getAll();

		const statsList = containerEl.createEl('ul', { cls: 'note-navigator-stats-list' });
		Object.entries(stats).forEach(([key, value]) => {
			const listItem = statsList.createEl('li');
			listItem.textContent = `${this.tab.formatToSentenceCase(key)}: ${value}`;
		});
	}
}


class FolderPickerSuggester extends SuggestModal<TFolder> {
	folders: TFolder[];
	onChoose: (folder: TFolder) => void;
	isProtected: (path: string) => boolean;
	constructor(app: App, onChoose: (folder: TFolder) => void, isProtected?: (path: string) => boolean) {
		super(app);
		this.onChoose = onChoose;
		this.isProtected = isProtected ?? (() => false);
		this.folders = this.app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder && !this.isProtected(f.path)).sort((a, b) => a.path.localeCompare(b.path));
	}

	async onOpen() {
		await super.onOpen();
		this.inputEl.classList.add("prompt-input");
		(window as { promptInputEl?: HTMLInputElement }).promptInputEl = this.inputEl;
	}

	getSuggestions(query: string): TFolder[] {
		return this.folders.filter(f => f.path.toLowerCase().includes(query.toLowerCase()));
	}
	renderSuggestion(folder: TFolder, el: HTMLElement) {
		el.setText(folder.path);
	}
	onChooseSuggestion(folder: TFolder, evt: MouseEvent | KeyboardEvent): void {
		this.close();
		void this.onChoose(folder);
	}
}

