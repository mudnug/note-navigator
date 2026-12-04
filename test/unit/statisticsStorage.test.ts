import { describe, expect, it, vi } from 'vitest';

import type NoteNavigator from '../../src/main';
import { DEFAULT_SETTINGS, type NoteNavigatorSettings } from '../../src/settings';
import { StatisticsStorage, StatsKey } from '../../src/statisticsStorage';

function makePlugin(settingsOverride: Partial<NoteNavigatorSettings> = {}) {
	const localStore = new Map<string, string>();
	const settings: NoteNavigatorSettings = { ...DEFAULT_SETTINGS, ...settingsOverride };
	const saveSettings = vi.fn(async (_throwOnError?: boolean) => {});
	const plugin = {
		app: {
			loadLocalStorage: vi.fn((key: string) => localStore.get(key) ?? null),
			saveLocalStorage: vi.fn((key: string, value: string | null) => {
				if (value === null) {
					localStore.delete(key);
				} else {
					localStore.set(key, value);
				}
			}),
		},
		saveSettings,
		settings,
	};
	return { localStore, plugin: plugin as unknown as NoteNavigator, saveSettings, settings };
}

describe('StatisticsStorage', () => {
	it('gets, sets, increments, and resets in pluginStorage mode', () => {
		const { plugin, saveSettings, settings } = makePlugin();
		const storage = new StatisticsStorage(plugin, 'pluginStorage');

		expect(storage.getMode()).toBe('pluginStorage');
		expect(storage.get(StatsKey.DeletedFiles)).toBe(0);

		storage.increment(StatsKey.DeletedFiles);
		storage.increment(StatsKey.DeletedFiles, 0);
		storage.increment(StatsKey.FilesNavigated, 3);
		expect(settings.numberOfDeletedFiles).toBe(1);
		expect(settings.numberOfFilesNavigated).toBe(3);

		expect(storage.getAll()).toEqual({
			numberOfDeletedAttachments: 0,
			numberOfDeletedFiles: 1,
			numberOfDeletedFolders: 0,
			numberOfFilesNavigated: 3,
			numberOfSettingViews: 0,
		});

		storage.reset();
		expect(settings.numberOfDeletedFiles).toBe(0);
		expect(settings.numberOfFilesNavigated).toBe(0);
		expect(saveSettings).toHaveBeenCalledTimes(1);
	});

	it('gets, sets, increments, and resets in browserStorage mode', () => {
		const { localStore, plugin, saveSettings } = makePlugin();
		const storage = new StatisticsStorage(plugin, 'browserStorage');

		storage.set(StatsKey.DeletedFolders, 4);
		storage.increment(StatsKey.DeletedFolders, 2);
		expect(storage.get(StatsKey.DeletedFolders)).toBe(6);
		expect(localStore.get('note-navigator-stats-numberOfDeletedFolders')).toBe('6');

		storage.reset();
		expect(storage.get(StatsKey.DeletedFolders)).toBe(0);
		expect(saveSettings).not.toHaveBeenCalled();
	});

	it('migrates statistics between pluginStorage and browserStorage', async () => {
		const { localStore, plugin, settings } = makePlugin({ numberOfDeletedFiles: 5, numberOfSettingViews: 2 });
		const storage = new StatisticsStorage(plugin, 'pluginStorage');

		await storage.setMode('browserStorage');
		expect(storage.getMode()).toBe('browserStorage');
		expect(settings.statisticsStorageMode).toBe('browserStorage');
		expect(settings.numberOfDeletedFiles).toBe(0);
		expect(localStore.get('note-navigator-stats-numberOfDeletedFiles')).toBe('5');
		expect(storage.get(StatsKey.SettingViews)).toBe(2);

		await storage.setMode('pluginStorage');
		expect(storage.getMode()).toBe('pluginStorage');
		expect(settings.statisticsStorageMode).toBe('pluginStorage');
		expect(settings.numberOfDeletedFiles).toBe(5);
		expect(localStore.has('note-navigator-stats-numberOfDeletedFiles')).toBe(false);
	});

	it('rolls back settings when migration saveSettings fails', async () => {
		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { plugin, saveSettings, settings } = makePlugin({ numberOfDeletedFiles: 7 });
		saveSettings.mockRejectedValueOnce(new Error('save failed'));
		const storage = new StatisticsStorage(plugin, 'pluginStorage');

		await expect(storage.setMode('browserStorage')).rejects.toThrow('save failed');
		expect(storage.getMode()).toBe('pluginStorage');
		expect(settings.statisticsStorageMode).toBe('pluginStorage');
		expect(settings.numberOfDeletedFiles).toBe(7);

		errSpy.mockRestore();
	});

	it('switches mode without migrating when migrate is false', async () => {
		const { plugin, saveSettings, settings } = makePlugin({ numberOfDeletedFiles: 9 });
		const storage = new StatisticsStorage(plugin, 'pluginStorage');

		await storage.setMode('browserStorage', false);
		expect(storage.getMode()).toBe('browserStorage');
		expect(settings.numberOfDeletedFiles).toBe(9);
		expect(saveSettings).not.toHaveBeenCalled();
	});
});
