import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, CachedMetadata, TAbstractFile, TFile, TFolder } from 'obsidian';
import { notices } from 'obsidian';

import { DeletionHelper } from '../../src/deletionHelper';
import { DEFAULT_SETTINGS, type NoteNavigatorSettings } from '../../src/settings';
import { createMockFile, createMockFolder, indexVaultTree } from './helpers';

function makeApp(root: TFolder, caches: Map<string, CachedMetadata> = new Map()) {
	const byPath = indexVaultTree(root);
	const trashed: TAbstractFile[] = [];
	const createdFolders: string[] = [];
	const createdFiles: string[] = [];

	const app = {
		fileManager: {
			trashFile: vi.fn(async (item: TAbstractFile) => {
				trashed.push(item);
				byPath.delete(item.path);
				return true;
			}),
		},
		metadataCache: {
			getFileCache: (file: TFile) => caches.get(file.path) ?? null,
			getFirstLinkpathDest: (linkpath: string) => byPath.get(linkpath) ?? null,
		},
		vault: {
			createBinary: vi.fn(async (path: string) => {
				createdFiles.push(path);
				const file = createMockFile(path);
				byPath.set(path, file);
				return file;
			}),
			createFolder: vi.fn(async (path: string) => {
				createdFolders.push(path);
				const folder = createMockFolder(path);
				byPath.set(path, folder);
				return folder;
			}),
			getAbstractFileByPath: (path: string) => byPath.get(path) ?? null,
			getMarkdownFiles: () => Array.from(byPath.values()).filter((f): f is TFile => 'extension' in f && (f as TFile).extension === 'md'),
			readBinary: vi.fn(async () => new ArrayBuffer(4)),
		},
	} as unknown as App;

	return { app, byPath, createdFiles, createdFolders, trashed };
}

describe('DeletionHelper', () => {
	beforeEach(() => {
		notices.length = 0;
	});

	describe('isProtectedOrContainsProtected', () => {
		it('handles exact, recursive, root, and descendant protection', () => {
			const root = createMockFolder('');
			const exact = createMockFolder('Exact', root);
			const exactChild = createMockFolder('Exact/Child', exact);
			const rec = createMockFolder('Rec', root);
			const recChild = createMockFolder('Rec/Child', rec);
			const parentOfProtected = createMockFolder('Parent', root);
			createMockFolder('Parent/Inner', parentOfProtected);
			const other = createMockFolder('Other', root);

			const settings: NoteNavigatorSettings = {
				...DEFAULT_SETTINGS,
				protectedFolders: [
					{ path: 'Exact', recursive: false },
					{ path: 'Rec', recursive: true },
					{ path: 'Parent/Inner', recursive: false },
				],
			};

			const { app } = makeApp(root);
			const helper = new DeletionHelper(app, settings);

			expect(helper.isProtectedOrContainsProtected(exact)).toBe(true);
			expect(helper.isProtectedOrContainsProtected(exactChild)).toBe(false);
			expect(helper.isProtectedOrContainsProtected(rec)).toBe(true);
			expect(helper.isProtectedOrContainsProtected(recChild)).toBe(true);
			expect(helper.isProtectedOrContainsProtected(parentOfProtected)).toBe(true);
			expect(helper.isProtectedOrContainsProtected(other)).toBe(false);
			expect(helper.isProtectedOrContainsProtected(null)).toBe(false);
		});

		it('treats recursive root protection as protecting all subfolders', () => {
			const root = createMockFolder('');
			const sub = createMockFolder('Sub', root);
			const settings: NoteNavigatorSettings = {
				...DEFAULT_SETTINGS,
				protectedFolders: [{ path: '', recursive: true }],
			};
			const { app } = makeApp(root);
			const helper = new DeletionHelper(app, settings);

			expect(helper.isProtectedOrContainsProtected(root)).toBe(true);
			expect(helper.isProtectedOrContainsProtected(sub)).toBe(true);
		});
	});

	describe('prepareForDeletion & handleAttachmentsAndFolders', () => {
		it('respects maxDirectoryDeleteTraversal and protected folders', async () => {
			const root = createMockFolder('');
			const l1 = createMockFolder('L1', root);
			const l2 = createMockFolder('L1/L2', l1);
			const l3 = createMockFolder('L1/L2/L3', l2);
			const note = createMockFile('L1/L2/L3/note.md', l3);
			const img = createMockFile('L1/L2/L3/pic.png', l3);

			const caches = new Map<string, CachedMetadata>([
				['L1/L2/L3/note.md', { embeds: [{ link: 'L1/L2/L3/pic.png' }] } as unknown as CachedMetadata],
			]);
			const settings: NoteNavigatorSettings = {
				...DEFAULT_SETTINGS,
				maxDirectoryDeleteTraversal: 2,
				protectedFolders: [{ path: 'L1', recursive: false }],
				removeEmptyFolders: true,
				removeOrphanAttachments: true,
			};

			const { app } = makeApp(root, caches);
			const helper = new DeletionHelper(app, settings);

			const [attachments, folders] = await helper.prepareForDeletion(note);
			expect(attachments).toEqual([img]);
			// L3 and L2 are orphaned (depth 2), L1 is protected so excluded
			expect(Array.from(folders)).toEqual([l3, l2]);
		});

		it('skips orphan attachments when removeOrphanAttachments is false', async () => {
			const root = createMockFolder('');
			const folder = createMockFolder('Folder', root);
			const note = createMockFile('Folder/note.md', folder);
			const img = createMockFile('Folder/pic.png', folder);
			const caches = new Map<string, CachedMetadata>([
				['Folder/note.md', { embeds: [{ link: 'Folder/pic.png' }] } as unknown as CachedMetadata],
			]);
			const settings: NoteNavigatorSettings = {
				...DEFAULT_SETTINGS,
				removeEmptyFolders: true,
				removeOrphanAttachments: false,
			};

			const { app, trashed } = makeApp(root, caches);
			const helper = new DeletionHelper(app, settings);

			const [attachments, folders] = await helper.prepareForDeletion(note);
			expect(attachments).toEqual([img]);
			// Folder still has pic.png because removeOrphanAttachments is false
			expect(folders.size).toBe(0);

			await helper.handleAttachmentsAndFolders(attachments, folders);
			expect(trashed).toEqual([]);
		});
	});

	describe('deleteBatch & safeDelete', () => {
		it('skips protected folders and non-empty folders', async () => {
			const root = createMockFolder('');
			const protectedFolder = createMockFolder('Protected', root);
			const nonEmptyFolder = createMockFolder('NonEmpty', root);
			createMockFile('NonEmpty/keep.md', nonEmptyFolder);
			const emptyFolder = createMockFolder('Empty', root);

			const settings: NoteNavigatorSettings = {
				...DEFAULT_SETTINGS,
				protectedFolders: [{ path: 'Protected', recursive: false }],
				showDeleteNotice: false,
			};

			const { app, trashed } = makeApp(root);
			const helper = new DeletionHelper(app, settings);

			expect(await helper.safeDelete(protectedFolder, null, 0)).toBe(false);
			const deleted = await helper.deleteBatch([protectedFolder, nonEmptyFolder, emptyFolder], 0, false);
			expect(deleted).toEqual([emptyFolder]);
			expect(trashed).toEqual([emptyFolder]);
		});

		it('reports errors cleanly when trashFile throws', async () => {
			const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
			const root = createMockFolder('');
			const note = createMockFile('note.md', root);
			const { app } = makeApp(root);
			(app.fileManager.trashFile as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('disk error'));

			const helper = new DeletionHelper(app, { ...DEFAULT_SETTINGS, showDeleteNotice: false });
			const deleted = await helper.deleteBatch([note], 0, false);

			expect(deleted).toEqual([]);
			expect(notices.some(n => String(n.message).includes('An error occurred while deleting file.'))).toBe(true);
			errSpy.mockRestore();
		});

		it('does not show the undo notice when trashFile resolves false', async () => {
			// Obsidian shows its own error notice and resolves false when the file
			// cannot be trashed (e.g. system trash for a file outside the vault).
			const root = createMockFolder('');
			const note = createMockFile('note.md', root);
			const { app } = makeApp(root);
			(app.fileManager.trashFile as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);

			const helper = new DeletionHelper(app, { ...DEFAULT_SETTINGS, showDeleteNotice: true });
			const deleted = await helper.deleteBatch([note], 0, true);

			expect(deleted).toEqual([]);
			expect(notices).toEqual([]);
		});
	});

	describe('restoreSnapshots', () => {
		it('restores folders and files and reports partial failures', async () => {
			const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
			const root = createMockFolder('');
			const existingFile = createMockFile('exists.md', root);
			const { app, createdFiles, createdFolders } = makeApp(root);
			const helper = new DeletionHelper(app, DEFAULT_SETTINGS);

			const restoreFn = (helper as unknown as {
				restoreSnapshots: (snapshots: unknown[]) => Promise<void>;
			}).restoreSnapshots.bind(helper);

			await restoreFn([
				{
					files: [
						{ ctime: 1, data: new ArrayBuffer(2), mtime: 2, path: 'Restored/note.md' },
						{ ctime: 1, data: new ArrayBuffer(2), mtime: 2, path: existingFile.path },
					],
					folders: ['Restored/Sub', 'Restored'],
					path: 'Restored',
				},
			]);

			expect(createdFolders).toEqual(['Restored', 'Restored/Sub']);
			expect(createdFiles).toEqual(['Restored/note.md']);
			expect(notices.some(n => String(n.message).includes('Restored 3 items; could not restore 1.'))).toBe(true);
			errSpy.mockRestore();
		});
	});
});
