import { describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';

import { FileSorter } from '../../src/fileSorter';
import { DEFAULT_SETTINGS, type NoteNavigatorSettings } from '../../src/settings';
import { createMockFile } from './helpers';

function makeApp(sortOrder?: unknown, hasLeaf = true): App {
	return {
		workspace: {
			getLeavesOfType: () =>
				hasLeaf
					? [{ view: { getState: () => ({ sortOrder }) } }]
					: [],
		},
	} as unknown as App;
}

describe('FileSorter', () => {
	const settings: NoteNavigatorSettings = { ...DEFAULT_SETTINGS };

	describe('customSort', () => {
		it('sorts by created time ascending and descending', () => {
			const a = createMockFile('a.md', null, { ctime: 300 });
			const b = createMockFile('b.md', null, { ctime: 100 });
			const c = createMockFile('c.md', null, { ctime: 200 });
			const sorter = new FileSorter(makeApp(), settings);

			expect(sorter.customSort([a, b, c], 'created', 'ascending').map(f => f.basename)).toEqual(['b', 'c', 'a']);
			expect(sorter.customSort([a, b, c], 'created', 'descending').map(f => f.basename)).toEqual(['a', 'c', 'b']);
		});

		it('sorts by modified time ascending and descending', () => {
			const a = createMockFile('a.md', null, { mtime: 200 });
			const b = createMockFile('b.md', null, { mtime: 500 });
			const c = createMockFile('c.md', null, { mtime: 100 });
			const sorter = new FileSorter(makeApp(), settings);

			expect(sorter.customSort([a, b, c], 'modified', 'ascending').map(f => f.basename)).toEqual(['c', 'a', 'b']);
			expect(sorter.customSort([a, b, c], 'modified', 'descending').map(f => f.basename)).toEqual(['b', 'a', 'c']);
		});

		it('sorts by name using natural numeric and case-insensitive order', () => {
			const f10 = createMockFile('Note 10.md');
			const f2 = createMockFile('note 2.md');
			const f1 = createMockFile('Note 1.md');
			const sorter = new FileSorter(makeApp(), settings);

			expect(sorter.customSort([f10, f2, f1], 'name', 'ascending').map(f => f.basename)).toEqual([
				'Note 1',
				'note 2',
				'Note 10',
			]);
			expect(sorter.customSort([f10, f2, f1], 'name', 'descending').map(f => f.basename)).toEqual([
				'Note 10',
				'note 2',
				'Note 1',
			]);
		});
	});

	describe('getFileExplorerSortConfig', () => {
		it.each([
			['alphabetical', { field: 'name', order: 'ascending' }],
			['alphabeticalReverse', { field: 'name', order: 'descending' }],
			['byCreatedTime', { field: 'created', order: 'descending' }],
			['byCreatedTimeReverse', { field: 'created', order: 'ascending' }],
			['byModifiedTime', { field: 'modified', order: 'descending' }],
			['byModifiedTimeReverse', { field: 'modified', order: 'ascending' }],
		] as const)('maps %s correctly', (sortOrder, expected) => {
			const sorter = new FileSorter(makeApp(sortOrder), settings);
			expect(sorter.getFileExplorerSortConfig()).toEqual(expected);
		});

		it('falls back to alphabetical when file-explorer leaf is missing', () => {
			const sorter = new FileSorter(makeApp(undefined, false), settings);
			expect(sorter.getFileExplorerSortConfig()).toEqual({ field: 'name', order: 'ascending' });
		});

		it('falls back to alphabetical when sortOrder is non-string or invalid', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const debugSettings = { ...settings, enableDebugLogging: true };

			const nonStringSorter = new FileSorter(makeApp(123), debugSettings);
			expect(nonStringSorter.getFileExplorerSortConfig()).toEqual({ field: 'name', order: 'ascending' });

			const invalidSorter = new FileSorter(makeApp('unknownOrder'), debugSettings);
			expect(invalidSorter.getFileExplorerSortConfig()).toEqual({ field: 'name', order: 'ascending' });
			expect(warnSpy).toHaveBeenCalledTimes(1);

			warnSpy.mockRestore();
		});
	});
});
