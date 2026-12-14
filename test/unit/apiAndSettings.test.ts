import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Editor } from 'obsidian';
import { notices } from 'obsidian';

import { createNoteNavigatorAPI } from '../../src/api';
import NoteNavigator from '../../src/main';
import { ProtectedFolderIcons } from '../../src/protectedFolderIcons';
import { scrollToEndAndBeyond } from '../../src/scrollHelper';
import { DEFAULT_SETTINGS, NoteNavigatorSettingTab, type CategorizedNoteDefaultFolder } from '../../src/settings';
import { createMockFolder } from './helpers';

type SettingItemShape = {
	control?: {
		key?: string;
		options?: Record<string, string>;
		type?: string;
	};
	desc?: string;
	name?: string;
	visible?: boolean | (() => boolean);
};

function getCategorizedSettingItems(settings: Partial<typeof DEFAULT_SETTINGS>): SettingItemShape[] {
	const plugin = { settings: { ...DEFAULT_SETTINGS, ...settings } } as unknown as NoteNavigator;
	const tab = new NoteNavigatorSettingTab({} as App, plugin);
	const groups = tab.getSettingDefinitions() as unknown as Array<{ items?: SettingItemShape[] }>;
	return groups.flatMap((group) => group.items ?? []);
}

function fallbackVisibleFor(mode: CategorizedNoteDefaultFolder): boolean {
	const fallback = getCategorizedSettingItems({ categorizedNoteDefaultFolder: mode })
		.find((item) => item.name === 'Fallback folder');
	if (!fallback) throw new Error('Fallback folder setting is missing');
	return typeof fallback.visible === 'function' ? fallback.visible() : fallback.visible === true;
}

describe('API, Settings, ProtectedFolderIcons, and ScrollHelper', () => {
	beforeEach(() => {
		notices.length = 0;
		vi.stubGlobal('createFragment', (cb: (el: unknown) => void) => {
			const el = {
				append: () => {},
				createEl: () => ({ addClass: () => {}, setAttr: () => {} }),
			};
			cb(el);
			return el;
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('throws when NoteNavigatorAPI is called before initialization', async () => {
		const api = createNoteNavigatorAPI();
		expect(api.apiVersion).toBe(1);
		expect(() => api.openCategorizedNoteModal()).toThrow('Note Navigator API is not initialized.');
		await expect(api.openNextNoteInActiveFolder()).rejects.toThrow('Note Navigator API is not initialized.');
		await expect(api.openPreviousNoteInActiveFolder()).rejects.toThrow('Note Navigator API is not initialized.');
		expect(() =>
			api.registerCategorizedNoteModalButton({ id: 'x', onClick: () => {}, text: 'X' }),
		).toThrow('Note Navigator API is not initialized.');
	});

	it('initializes and resets same-folder navigation API methods on unload', async () => {
		const first = { extension: 'md', path: 'Folder/1.md' };
		const second = { extension: 'md', path: 'Folder/2.md' };
		const previous = { extension: 'md', path: 'Folder/0.md' };
		const openFile = vi.fn(async () => {});
		const trigger = vi.fn();
		const cleanupCallbacks: Array<() => void> = [];
		const getAdjacentFileInFolder = vi.fn((_file: unknown, direction: 'next' | 'prev'): typeof second | null =>
			direction === 'next' ? second : previous,
		);
		const plugin = new NoteNavigator(
			{
				workspace: {
					getActiveFile: () => first,
					getLeaf: () => ({ openFile }),
					trigger,
				},
			} as unknown as App,
			{ id: 'note-navigator' } as never,
		);
		(plugin as unknown as { fileHelper: unknown }).fileHelper = {
			getAdjacentFileInFolder,
		};
		plugin.register = (callback: () => void) => cleanupCallbacks.push(callback);
		(plugin as unknown as { initializePublicAPI: () => void }).initializePublicAPI();

		expect(trigger).toHaveBeenCalledWith('note-navigator:api-ready', plugin.api);
		await expect(plugin.api.openNextNoteInActiveFolder()).resolves.toBe(second);
		await expect(plugin.api.openPreviousNoteInActiveFolder()).resolves.toBe(previous);
		expect(getAdjacentFileInFolder).toHaveBeenNthCalledWith(1, first, 'next');
		expect(getAdjacentFileInFolder).toHaveBeenNthCalledWith(2, first, 'prev');
		expect(openFile).toHaveBeenNthCalledWith(1, second);
		expect(openFile).toHaveBeenNthCalledWith(2, previous);

		getAdjacentFileInFolder.mockReturnValue(null);
		await expect(plugin.api.openNextNoteInActiveFolder()).resolves.toBeNull();
		expect(openFile).toHaveBeenCalledTimes(2);

		cleanupCallbacks.forEach((cleanup) => cleanup());
		await expect(plugin.api.openNextNoteInActiveFolder()).rejects.toThrow('Note Navigator API is not initialized.');
		await expect(plugin.api.openPreviousNoteInActiveFolder()).rejects.toThrow('Note Navigator API is not initialized.');
	});

	it('validates and unregisters custom categorized note modal buttons', () => {
		const plugin = new NoteNavigator({} as App, { id: 'note-navigator', name: 'Note Navigator', version: '1.0.0' } as never);
		const registerFn = (plugin as unknown as {
			registerCategorizedNoteModalButton: (btn: { id: string; text: string; onClick: () => void }) => () => void;
		}).registerCategorizedNoteModalButton.bind(plugin);

		expect(() => registerFn({ id: ' ', onClick: () => {}, text: 'Valid' })).toThrow();
		expect(() => registerFn({ id: 'valid', onClick: () => {}, text: ' ' })).toThrow();

		const dispose = registerFn({ id: 'btn-1', onClick: () => {}, text: 'Custom' });
		expect(() => registerFn({ id: 'btn-1', onClick: () => {}, text: 'Dup' })).toThrow(/already registered/);

		dispose();
		// Can re-register after disposal
		expect(() => registerFn({ id: 'btn-1', onClick: () => {}, text: 'Custom' })).not.toThrow();
	});

	it('checks note-cleaner API compatibility in shouldAddProjectLinkFirstLine', () => {
		const getPlugin = vi.fn();
		const plugin = new NoteNavigator({ plugins: { getPlugin } } as unknown as App, { id: 'note-navigator' } as never);
		const check = (plugin as unknown as { shouldAddProjectLinkFirstLine: () => boolean }).shouldAddProjectLinkFirstLine.bind(plugin);

		getPlugin.mockReturnValue(null);
		expect(check()).toBe(false);

		getPlugin.mockReturnValue({ api: { apiVersion: 2, shouldAddProjectLinkFirstLine: () => true } });
		expect(check()).toBe(false);

		getPlugin.mockReturnValue({ api: { apiVersion: 1, shouldAddProjectLinkFirstLine: () => true } });
		expect(check()).toBe(true);
	});

	it('defaults categorized note default and fallback folders to current folder with no last selected folder', () => {
		expect(DEFAULT_SETTINGS.categorizedNoteDefaultFolder).toBe('currentFolder');
		expect(DEFAULT_SETTINGS.categorizedNoteFallbackFolder).toBe('currentFolder');
		expect(DEFAULT_SETTINGS.categorizedNoteLastSelectedFolder).toBeNull();
	});

	it('defines a single fallback dropdown limited to the two fallback folders', () => {
		const items = getCategorizedSettingItems({});
		const fallbackItems = items.filter((item) => item.control?.key?.toLowerCase().includes('fallback'));

		expect(fallbackItems).toHaveLength(1);
		expect(fallbackItems[0].name).toBe('Fallback folder');
		expect(fallbackItems[0].control?.key).toBe('categorizedNoteFallbackFolder');
		expect(fallbackItems[0].control?.options).toEqual({ currentFolder: 'Current folder', inbox: 'Inbox' });
	});

	it('shows the Fallback folder setting only for default modes that use it', () => {
		const modesThatUseFallback = ['lastSelectedFolder', 'preferCurrentProject'];
		const modesThatIgnoreFallback = ['currentFolder', 'inbox'];

		for (const mode of modesThatUseFallback) {
			expect(fallbackVisibleFor(mode as CategorizedNoteDefaultFolder)).toBe(true);
		}
		for (const mode of modesThatIgnoreFallback) {
			expect(fallbackVisibleFor(mode as CategorizedNoteDefaultFolder)).toBe(false);
		}
	});

	it('describes the Fallback folder relative to the selected default folder', () => {
		const fallbackDesc = (mode: CategorizedNoteDefaultFolder) =>
			getCategorizedSettingItems({ categorizedNoteDefaultFolder: mode })
				.find((item) => item.name === 'Fallback folder')?.desc;

		expect(fallbackDesc('lastSelectedFolder')).toContain('Last selected folder');
		expect(fallbackDesc('preferCurrentProject')).toContain('Prefer current project');
		expect(fallbackDesc('lastSelectedFolder')).not.toContain('Prefer current project');
		expect(fallbackDesc('preferCurrentProject')).not.toContain('Last selected folder');
	});

	it('formats statistics keys to sentence case', () => {
		const tab = new NoteNavigatorSettingTab({} as App, {} as NoteNavigator);
		expect(tab.formatToSentenceCase('numberOfDeletedFiles')).toBe('Deleted files');
		expect(tab.formatToSentenceCase('numberOfFilesNavigated')).toBe('Files navigated');
	});

	it('ProtectedFolderIcons.handleDelete removes deleted folder and descendants', async () => {
		const root = createMockFolder('');
		const folder = createMockFolder('Protected', root);
		const saveSettings = vi.fn(async () => {});
		const refreshSettingsTab = vi.fn();
		const plugin = {
			refreshSettingsTab,
			saveSettings,
			settings: {
				...DEFAULT_SETTINGS,
				protectedFolders: [
					{ path: 'Protected', recursive: true },
					{ path: 'Protected/Sub', recursive: false },
					{ path: 'Keep', recursive: true },
				],
				showProtectedFolderIcons: false,
			},
		} as unknown as NoteNavigator;

		const icons = new ProtectedFolderIcons(plugin);
		vi.spyOn(icons, 'apply').mockImplementation(() => {});

		await icons.handleDelete(folder);
		expect(plugin.settings.protectedFolders).toEqual([{ path: 'Keep', recursive: true }]);
		expect(saveSettings).toHaveBeenCalledTimes(1);
		expect(refreshSettingsTab).toHaveBeenCalledTimes(1);
	});

	it('scrollToEndAndBeyond notifies when no editor and scrolls when editor is present', () => {
		scrollToEndAndBeyond(undefined as unknown as Editor);
		expect(notices.some(n => n.message === 'No active editor to scroll.')).toBe(true);

		const setCursor = vi.fn();
		const scrollDOM = { clientHeight: 400, scrollHeight: 1200, scrollTop: 0, style: { paddingBottom: '' } };
		const editor = {
			cm: { scrollDOM },
			getLine: () => 'last line text',
			lastLine: () => 5,
			setCursor,
		} as unknown as Editor;

		scrollToEndAndBeyond(editor);
		expect(setCursor).toHaveBeenCalledWith({ ch: 14, line: 5 });
		expect(scrollDOM.style.paddingBottom).toBe('100px');
		expect(scrollDOM.scrollTop).toBe(1200);
	});
});
