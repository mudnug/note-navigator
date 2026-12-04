import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Editor } from 'obsidian';
import { notices } from 'obsidian';

import { createNoteNavigatorAPI } from '../../src/api';
import NoteNavigator from '../../src/main';
import { ProtectedFolderIcons } from '../../src/protectedFolderIcons';
import { scrollToEndAndBeyond } from '../../src/scrollHelper';
import { DEFAULT_SETTINGS, NoteNavigatorSettingTab } from '../../src/settings';
import { createMockFolder } from './helpers';

describe('API, Settings, ProtectedFolderIcons, and ScrollHelper', () => {
	beforeEach(() => {
		notices.length = 0;
	});

	it('throws when NoteNavigatorAPI is called before initialization', () => {
		const api = createNoteNavigatorAPI();
		expect(api.apiVersion).toBe(1);
		expect(() => api.openCategorizedNoteModal()).toThrow('Note Navigator API is not initialized.');
		expect(() =>
			api.registerCategorizedNoteModalButton({ id: 'x', onClick: () => {}, text: 'X' }),
		).toThrow('Note Navigator API is not initialized.');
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
