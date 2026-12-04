import { describe, expect, it, vi } from 'vitest';
import type { App, CachedMetadata, TFile } from 'obsidian';

import { LinkHelper } from '../../src/linkHelper';
import { DEFAULT_SETTINGS, type NoteNavigatorSettings } from '../../src/settings';
import { createMockFile, createMockFolder, indexVaultTree } from './helpers';

function makeApp(
	files: TFile[],
	caches: Map<string, CachedMetadata>,
	linkDestinations: Map<string, TFile> = new Map(),
): App {
	const root = createMockFolder('');
	const byPath = indexVaultTree(root);
	for (const file of files) {
		byPath.set(file.path, file);
	}
	return {
		metadataCache: {
			getFileCache: (file: TFile) => caches.get(file.path) ?? null,
			getFirstLinkpathDest: (linkpath: string) => linkDestinations.get(linkpath) ?? null,
		},
		vault: {
			getAbstractFileByPath: (path: string) => byPath.get(path) ?? null,
			getMarkdownFiles: () => files.filter(f => f.extension === 'md'),
		},
	} as unknown as App;
}

describe('LinkHelper', () => {
	const settings: NoteNavigatorSettings = { ...DEFAULT_SETTINGS };

	describe('decodePath', () => {
		it('decodes URI-encoded paths and handles empty/nullish inputs', () => {
			const helper = new LinkHelper(makeApp([], new Map()), settings);
			expect(helper.decodePath('folder/my%20image.png')).toBe('folder/my image.png');
			expect(helper.decodePath('')).toBe('');
			expect(helper.decodePath(null)).toBe('');
			expect(helper.decodePath(undefined)).toBe('');
		});

		it('returns the original path when URI is malformed', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const helper = new LinkHelper(makeApp([], new Map()), { ...settings, enableDebugLogging: true });

			expect(helper.decodePath('bad%ZZpath.png')).toBe('bad%ZZpath.png');
			expect(warnSpy).toHaveBeenCalledTimes(1);

			warnSpy.mockRestore();
		});
	});

	describe('collectLinksFromFile', () => {
		it('collects standard links, embeds, and frontmatterLinks', () => {
			const note = createMockFile('note.md');
			const img = createMockFile('attachments/pic 1.png');
			const pdf = createMockFile('doc.pdf');
			const other = createMockFile('other.md');

			const caches = new Map<string, CachedMetadata>([
				[
					'note.md',
					{
						embeds: [{ link: 'pic%201.png' }],
						frontmatterLinks: [{ link: 'doc.pdf' }],
						links: [{ link: 'other.md' }],
					} as unknown as CachedMetadata,
				],
			]);
			const dests = new Map<string, TFile>([
				['pic%201.png', img],
				['doc.pdf', pdf],
				['other.md', other],
			]);

			const helper = new LinkHelper(makeApp([note, img, pdf, other], caches, dests), settings);
			const links = helper.collectLinksFromFile(note);

			expect(Array.from(links).sort()).toEqual([
				'attachments/pic 1.png',
				'doc.pdf',
				'other.md',
			]);
		});

		it('returns an empty set when metadata cache is missing', () => {
			const note = createMockFile('note.md');
			const helper = new LinkHelper(makeApp([note], new Map()), settings);
			expect(helper.collectLinksFromFile(note).size).toBe(0);
		});
	});

	describe('findSingularReferenceAttachments & countReferencesAcrossVault', () => {
		it('returns only non-markdown attachments referenced by the active note alone', async () => {
			const note1 = createMockFile('note1.md');
			const note2 = createMockFile('note2.md');
			const uniqueImg = createMockFile('unique.png');
			const sharedImg = createMockFile('shared.png');
			const linkedNote = createMockFile('linked.md');

			const caches = new Map<string, CachedMetadata>([
				[
					'note1.md',
					{
						embeds: [{ link: 'unique.png' }, { link: 'shared.png' }],
						links: [{ link: 'linked.md' }],
					} as unknown as CachedMetadata,
				],
				[
					'note2.md',
					{
						embeds: [{ link: 'shared.png' }],
					} as unknown as CachedMetadata,
				],
			]);
			const dests = new Map<string, TFile>([
				['unique.png', uniqueImg],
				['shared.png', sharedImg],
				['linked.md', linkedNote],
			]);

			const helper = new LinkHelper(
				makeApp([note1, note2, uniqueImg, sharedImg, linkedNote], caches, dests),
				settings,
			);

			const counts = helper.countReferencesAcrossVault();
			expect(counts.get('unique.png')).toBe(1);
			expect(counts.get('shared.png')).toBe(2);

			const singular = await helper.findSingularReferenceAttachments(note1);
			expect(singular).toEqual([uniqueImg]);
		});

		it('returns empty array for non-markdown files or notes with no links', async () => {
			const img = createMockFile('image.png');
			const emptyNote = createMockFile('empty.md');
			const helper = new LinkHelper(makeApp([img, emptyNote], new Map()), settings);

			expect(await helper.findSingularReferenceAttachments(img)).toEqual([]);
			expect(await helper.findSingularReferenceAttachments(emptyNote)).toEqual([]);
		});
	});
});
