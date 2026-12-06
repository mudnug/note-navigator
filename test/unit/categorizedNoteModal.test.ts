import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, TAbstractFile, TFile, TFolder } from 'obsidian';

import { CategorizedNoteModal } from '../../src/categorizedNoteModal';
import { createMockFile, createMockFolder, indexVaultTree } from './helpers';

function makeApp(root: TFolder, activePath?: string) {
	const byPath = indexVaultTree(root);
	const activeFile = activePath ? (byPath.get(activePath) ?? null) : null;
	const trashFile = vi.fn(async () => {});

	return {
		fileManager: {
			getNewFileParent: (sourcePath: string) => {
				const file = sourcePath ? byPath.get(sourcePath) : null;
				return file?.parent ?? root;
			},
			trashFile,
		},
		vault: {
			getAbstractFileByPath: (path: string): TAbstractFile | null => byPath.get(path) ?? null,
			getFolderByPath: (path: string) => {
				const entry = byPath.get(path);
				return entry && 'children' in entry ? (entry as TFolder) : null;
			},
			getRoot: () => root,
			createFolder: async (path: string) => {
				const parentPath = path.split('/').slice(0, -1).join('/');
				const parent = byPath.get(parentPath) as TFolder;
				const folder = createMockFolder(path, parent);
				byPath.set(path, folder);
				return folder;
			},
		},
		workspace: {
			getActiveFile: () => activeFile,
		},
		trashFile,
	} as unknown as App & { trashFile: ReturnType<typeof vi.fn> };
}

type ModalInternals = {
	buildProjectOptions: () => Array<{ id: string; isInbox: boolean; label: string; path: string }>;
	createProject: (name: string) => Promise<void>;
	datePrefix: () => string;
	deriveWords: (body: string) => string;
	determinePreselection: () => { id: string; isInbox: boolean; label: string; path: string } | null;
	effectiveProjectSelector: () => 'dropdown' | 'listbox';
	generateFilename: () => string;
	getUniquePath: (folderPath: string, filename: string) => Promise<string>;
	hasUnsavedContent: () => boolean;
	isMarkdownOnlyLine: (line: string) => boolean;
	markdownView: { editor: { getValue: () => string } } | null;
	draftFile: TFile | null;
	draftPromoted: boolean;
	projects: Array<{ id: string; isInbox: boolean; label: string; path: string }>;
	reorderProjects: () => void;
	selectedProject: { id: string; isInbox: boolean; label: string; path: string } | null;
	stripMarkdown: (line: string) => string;
	titleInput: { value: string } | null;
};

describe('CategorizedNoteModal pure helpers', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('strips markdown, skips markdown-only lines, and derives up to 4 words', () => {
		const root = createMockFolder('');
		const modal = new CategorizedNoteModal(makeApp(root), () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		expect(modal.isMarkdownOnlyLine('![[image.png]]')).toBe(true);
		expect(modal.isMarkdownOnlyLine('![alt](pic.png)')).toBe(true);
		expect(modal.isMarkdownOnlyLine('[[Some Note]]')).toBe(true);
		expect(modal.isMarkdownOnlyLine('---')).toBe(true);
		expect(modal.isMarkdownOnlyLine('Hello world')).toBe(false);

		expect(modal.stripMarkdown('## **Hello** [[Path|Alias]] [link](url)')).toBe('Hello Alias link');

		const body = '\n![[embed.png]]\n---\n# **Meeting** with [[Alice]] about roadmap and budget';
		expect(modal.deriveWords(body)).toBe('Meeting with Alice about');
	});

	it('sanitizes filenames and falls back to body or untitled', () => {
		const root = createMockFolder('');
		const modal = new CategorizedNoteModal(makeApp(root), () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		modal.titleInput = { value: '2026-12-03 Bad:File*Name?"<>|' };
		expect(modal.generateFilename()).toBe('2026-12-03 BadFileName.md');

		modal.titleInput = { value: '2026-12-03 ' };
		modal.markdownView = { editor: { getValue: () => 'First line words here' } };
		expect(modal.generateFilename()).toBe('2026-12-03 First line words here.md');

		modal.markdownView = { editor: { getValue: () => '' } };
		expect(modal.generateFilename()).toBe('2026-12-03 untitled.md');
	});

	it('generates unique paths when collisions exist', async () => {
		const root = createMockFolder('');
		const projects = createMockFolder('Projects', root);
		createMockFile('Projects/Note.md', projects);
		createMockFile('Projects/Note 2.md', projects);

		const modal = new CategorizedNoteModal(makeApp(root), () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;
		await expect(modal.getUniquePath('Projects', 'Note.md')).resolves.toBe('Projects/Note 3.md');
	});

	it('builds project options, preselects active project, and reorders Inbox/Current first', () => {
		const root = createMockFolder('');
		const projects = createMockFolder('Projects', root);
		const alpha = createMockFolder('Projects/Alpha', projects);
		createMockFolder('Projects/Beta', projects);
		const nested = createMockFolder('Projects/Alpha/Sub', alpha);
		createMockFile('Projects/Alpha/Sub/active.md', nested);

		const modal = new CategorizedNoteModal(
			makeApp(root, 'Projects/Alpha/Sub/active.md'),
			() => {},
			'Projects',
			'Inbox',
		) as unknown as ModalInternals;

		modal.projects = modal.buildProjectOptions();
		modal.selectedProject = modal.determinePreselection();
		expect(modal.selectedProject?.id).toBe('Alpha');

		modal.reorderProjects();
		expect(modal.projects.map(p => p.id)).toEqual(['inbox', 'current-folder', 'Alpha', 'Beta']);
	});

	it('creates a project folder under the configured folder and selects it', async () => {
		const root = createMockFolder('');
		createMockFolder('Projects', root);
		const app = makeApp(root);
		const modal = new CategorizedNoteModal(app, () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		await modal.createProject('Product Launch');

		expect(app.vault.getFolderByPath('Projects/Product Launch')).not.toBeNull();
		expect(modal.selectedProject?.path).toBe('Projects/Product Launch');
	});

	it('creates a project folder at the vault root when no projects folder is configured', async () => {
		const root = createMockFolder('');
		const app = makeApp(root);
		const modal = new CategorizedNoteModal(app, () => {}, '', 'Inbox') as unknown as ModalInternals;

		await modal.createProject('Root Project');

		expect(app.vault.getFolderByPath('Root Project')).not.toBeNull();
		expect(modal.selectedProject?.path).toBe('Root Project');
	});

	it('detects unsaved content only when title or body differs from default', () => {
		const root = createMockFolder('');
		const modal = new CategorizedNoteModal(makeApp(root), () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		modal.titleInput = { value: '2026-12-03 ' };
		modal.markdownView = { editor: { getValue: () => '' } };
		expect(modal.hasUnsavedContent()).toBe(false);

		modal.titleInput = { value: '2026-12-03 Custom' };
		expect(modal.hasUnsavedContent()).toBe(true);

		modal.titleInput = { value: '2026-12-03 ' };
		modal.markdownView = { editor: { getValue: () => 'Draft body' } };
		expect(modal.hasUnsavedContent()).toBe(true);
	});

	it('trashes a leftover draft on close even when it was promoted', () => {
		const root = createMockFolder('');
		const draft = createMockFile('.drafts/quick-note-draft-123.md', root);
		const app = makeApp(root) as unknown as App & { trashFile: ReturnType<typeof vi.fn> };
		const trashFile = app.trashFile;
		const modal = new CategorizedNoteModal(app, () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		modal.draftFile = draft;
		modal.draftPromoted = true;
		modal.onClose();

		expect(trashFile).toHaveBeenCalledWith(draft);
		expect(modal.draftFile).toBeNull();
		expect(modal.draftPromoted).toBe(false);
	});

	it('does not call trashFile when there is no draft file', () => {
		const root = createMockFolder('');
		const app = makeApp(root) as unknown as App & { trashFile: ReturnType<typeof vi.fn> };
		const trashFile = app.trashFile;
		const modal = new CategorizedNoteModal(app, () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		modal.draftFile = null;
		modal.draftPromoted = true;
		modal.onClose();

		expect(trashFile).not.toHaveBeenCalled();
	});
});
