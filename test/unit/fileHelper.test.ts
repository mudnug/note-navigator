import { describe, expect, it } from 'vitest';
import type { App, TFolder } from 'obsidian';

import { FileHelper } from '../../src/fileHelper';
import { DEFAULT_SETTINGS, type NoteNavigatorSettings } from '../../src/settings';
import { createMockFile, createMockFolder } from './helpers';

function makeApp(root: TFolder, sortOrder = 'alphabetical'): App {
	return {
		vault: {
			getRoot: () => root,
		},
		workspace: {
			getLeavesOfType: () => [{ view: { getState: () => ({ sortOrder }) } }],
		},
	} as unknown as App;
}

describe('FileHelper', () => {
	const settings: NoteNavigatorSettings = { ...DEFAULT_SETTINGS };

	describe('getAdjacentFile', () => {
		it('navigates within activeFolder and wraps around without crossing folders', () => {
			const root = createMockFolder('');
			const folderA = createMockFolder('A', root);
			const a1 = createMockFile('A/1.md', folderA);
			const a2 = createMockFile('A/2.md', folderA);
			createMockFile('A/image.png', folderA);
			const folderB = createMockFolder('B', root);
			createMockFile('B/3.md', folderB);

			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.getAdjacentFile(a1, 'next', 'activeFolder')).toBe(a2);
			expect(helper.getAdjacentFile(a2, 'next', 'activeFolder')).toBe(a1);
			expect(helper.getAdjacentFile(a1, 'prev', 'activeFolder')).toBe(a2);
		});

		it('returns the same file when activeFolder has only one markdown note', () => {
			const root = createMockFolder('');
			const folderA = createMockFolder('A', root);
			const only = createMockFile('A/only.md', folderA);
			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.getAdjacentFile(only, 'next', 'activeFolder')).toBe(only);
			expect(helper.getAdjacentFile(only, 'prev', 'activeFolder')).toBe(only);
		});

		it('returns null when currentFile has no parent in activeFolder scope', () => {
			const root = createMockFolder('');
			const orphan = createMockFile('orphan.md', null);
			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.getAdjacentFile(orphan, 'next', 'activeFolder')).toBeNull();
		});

		it('navigates across folders in entireVault scope', () => {
			const root = createMockFolder('');
			const rootNote = createMockFile('Root.md', root);
			const folderA = createMockFolder('A', root);
			const a1 = createMockFile('A/1.md', folderA);
			const folderB = createMockFolder('B', root);
			const b1 = createMockFile('B/1.md', folderB);

			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.getAdjacentFile(rootNote, 'next', 'entireVault')).toBe(a1);
			expect(helper.getAdjacentFile(a1, 'next', 'entireVault')).toBe(b1);
			expect(helper.getAdjacentFile(b1, 'next', 'entireVault')).toBe(rootNote);
			expect(helper.getAdjacentFile(rootNote, 'prev', 'entireVault')).toBe(b1);
		});
	});

	describe('getAdjacentFileInFolder', () => {
		it('navigates forward and backward without wrapping at folder boundaries', () => {
			const root = createMockFolder('');
			const folder = createMockFolder('Folder', root);
			const first = createMockFile('Folder/1.md', folder);
			const second = createMockFile('Folder/2.md', folder);
			const third = createMockFile('Folder/3.md', folder);
			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.getAdjacentFileInFolder(first, 'next')).toBe(second);
			expect(helper.getAdjacentFileInFolder(second, 'prev')).toBe(first);
			expect(helper.getAdjacentFileInFolder(third, 'next')).toBeNull();
			expect(helper.getAdjacentFileInFolder(first, 'prev')).toBeNull();
		});
	});

	describe('folder emptiness helpers', () => {
		it('isFolderCurrentlyEmpty checks direct files and folders', () => {
			const root = createMockFolder('');
			const empty = createMockFolder('empty', root);
			const withFile = createMockFolder('withFile', root);
			createMockFile('withFile/note.md', withFile);
			const withSubfolder = createMockFolder('withSub', root);
			createMockFolder('withSub/child', withSubfolder);

			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.isFolderCurrentlyEmpty(empty)).toBe(true);
			expect(helper.isFolderCurrentlyEmpty(withFile)).toBe(false);
			expect(helper.isFolderCurrentlyEmpty(withSubfolder)).toBe(false);
		});

		it('wouldFolderBeEmpty accounts for scheduled file and folder deletions', () => {
			const root = createMockFolder('');
			const folder = createMockFolder('folder', root);
			const note = createMockFile('folder/note.md', folder);
			const sub = createMockFolder('folder/sub', folder);

			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.wouldFolderBeEmpty(folder, [note], new Set())).toBe(false);
			expect(helper.wouldFolderBeEmpty(folder, [note], new Set([sub]))).toBe(true);
		});

		it('isFolderEmptyAfterDeletion respects maxDepth and sibling items', () => {
			const root = createMockFolder('');
			const parent = createMockFolder('parent', root);
			const child = createMockFolder('parent/child', parent);
			const note = createMockFile('parent/child/note.md', child);
			const sibling = createMockFile('parent/keep.md', parent);

			const helper = new FileHelper(makeApp(root), settings);

			expect(helper.isFolderEmptyAfterDeletion(child, [note], new Set(), 0)).toBe(true);
			// Parent still contains sibling.md, so checking parent at maxDepth=1 returns false
			expect(helper.isFolderEmptyAfterDeletion(child, [note], new Set(), 1)).toBe(false);
			// If sibling is also deleted, parent becomes empty too
			expect(helper.isFolderEmptyAfterDeletion(child, [note, sibling], new Set(), 1)).toBe(true);
		});
	});
});
