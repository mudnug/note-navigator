import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, TAbstractFile, TFile, TFolder } from 'obsidian';

import { CategorizedNoteModal } from '../../src/categorizedNoteModal';
import type { NoteOpenTarget } from '../../src/categorizedNoteModal';
import type { CategorizedNoteDefaultFolder, CategorizedNoteFallbackFolder, CategorizedNoteLastSelectedFolder } from '../../src/settings';
import { createMockFile, createMockFolder, indexVaultTree } from './helpers';

function makeApp(root: TFolder, activePath?: string) {
	const byPath = indexVaultTree(root);
	const activeFile = activePath ? (byPath.get(activePath) ?? null) : null;
	const trashFile = vi.fn(async () => {});
	const openFile = vi.fn(async (_file: TFile, _openState?: { active?: boolean }) => {});
	const getLeaf = vi.fn(() => ({ openFile }));
	const setActiveLeaf = vi.fn((_leaf: unknown, _params?: { focus?: boolean }) => {});
	const create = vi.fn(async (path: string, _content: string) => {
		const file = createMockFile(path, null);
		byPath.set(path, file);
		return file;
	});

	return {
		fileManager: {
			getNewFileParent: (sourcePath: string) => {
				const file = sourcePath ? byPath.get(sourcePath) : null;
				return file?.parent ?? root;
			},
			trashFile,
		},
		vault: {
			create,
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
			getLeaf,
			setActiveLeaf,
		},
		create,
		getLeaf,
		openFile,
		setActiveLeaf,
		trashFile,
	} as unknown as App & {
		create: ReturnType<typeof vi.fn>;
		getLeaf: ReturnType<typeof vi.fn>;
		openFile: ReturnType<typeof vi.fn>;
		setActiveLeaf: ReturnType<typeof vi.fn>;
		trashFile: ReturnType<typeof vi.fn>;
	};
}

type ModalInternals = {
	buildProjectOptions: () => Array<{ id: string; isInbox: boolean; label: string; path: string }>;
	createNote: (target: NoteOpenTarget) => Promise<void>;
	createProject: (name: string) => Promise<void>;
	datePrefix: () => string;
	deriveWords: (body: string) => string;
	determinePreselection: (mode?: CategorizedNoteDefaultFolder) => { id: string; isInbox: boolean; label: string; path: string } | null;
	effectiveProjectSelector: () => 'dropdown' | 'listbox';
	generateFilename: () => string;
	getProjectDisplayValue: (option: { id: string; isInbox: boolean; label: string; path: string }) => string;
	getUniquePath: (folderPath: string, filename: string) => Promise<string>;
	hasUnsavedContent: () => boolean;
	isMarkdownOnlyLine: (line: string) => boolean;
	markdownView: { editor: { getValue: () => string } } | null;
	previousActiveLeaf: unknown;
	normalizeDefaultFolder: (value: unknown) => CategorizedNoteDefaultFolder;
	normalizeFallbackFolder: (value: unknown) => CategorizedNoteFallbackFolder;
	pendingDefaultFolder: CategorizedNoteDefaultFolder;
	resolveFallbackFolder: (fallback: CategorizedNoteFallbackFolder) => { id: string; isInbox: boolean; label: string; path: string } | null;
	resolveLastSelected: () => { id: string; isInbox: boolean; label: string; path: string } | null;
	draftFile: TFile | null;
	draftPromoted: boolean;
	projects: Array<{ id: string; isInbox: boolean; label: string; path: string }>;
	reorderProjects: () => void;
	selectedProject: { id: string; isInbox: boolean; label: string; path: string } | null;
	stripMarkdown: (line: string) => string;
	titleInput: { value: string } | null;
};

function makeModal(
	app: App,
	defaultFolder: CategorizedNoteDefaultFolder = 'currentFolder',
	lastSelectedFolder: CategorizedNoteLastSelectedFolder | null = null,
	onCreatePersist?: (defaultFolder: CategorizedNoteDefaultFolder, lastSelected: CategorizedNoteLastSelectedFolder | null) => void | Promise<void>,
	fallbackFolder: CategorizedNoteFallbackFolder = 'currentFolder',
): ModalInternals {
	return new CategorizedNoteModal(
		app,
		() => {},
		'Projects',
		'Inbox',
		undefined,
		[],
		() => false,
		'dropdown',
		defaultFolder,
		lastSelectedFolder,
		onCreatePersist,
		fallbackFolder,
	) as unknown as ModalInternals;
}

function makeProjectTree() {
	const root = createMockFolder('');
	const projects = createMockFolder('Projects', root);
	const alpha = createMockFolder('Projects/Alpha', projects);
	createMockFolder('Projects/Beta', projects);
	const nested = createMockFolder('Projects/Alpha/Sub', alpha);
	createMockFile('Projects/Alpha/Sub/active.md', nested);
	const other = createMockFolder('Other', root);
	createMockFile('Other/note.md', other);
	return root;
}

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

	it('builds project options, preselects active project in preferCurrentProject mode, and reorders Inbox/Current first', () => {
		const root = makeProjectTree();

		const modal = makeModal(makeApp(root, 'Projects/Alpha/Sub/active.md'), 'preferCurrentProject');

		modal.projects = modal.buildProjectOptions();
		modal.selectedProject = modal.determinePreselection();
		expect(modal.selectedProject?.id).toBe('Alpha');

		modal.reorderProjects();
		expect(modal.projects.map(p => p.id)).toEqual(['inbox', 'current-folder', 'Alpha', 'Beta']);
	});

	it('displays inbox and current folder options with emdash and path like the listbox, and projects by bare path', () => {
		const root = makeProjectTree();
		const modal = makeModal(makeApp(root, 'Projects/Alpha/Sub/active.md'));
		modal.projects = modal.buildProjectOptions();

		const inbox = modal.projects.find((option) => option.id === 'inbox');
		const current = modal.projects.find((option) => option.id === 'current-folder');
		const alpha = modal.projects.find((option) => option.id === 'Alpha');
		if (!inbox || !current || !alpha) throw new Error('expected inbox, current-folder, and Alpha options');

		expect(modal.getProjectDisplayValue(inbox)).toBe('Inbox — Inbox/2026');
		expect(modal.getProjectDisplayValue(current)).toBe('Current folder — Projects/Alpha/Sub');
		expect(modal.getProjectDisplayValue(alpha)).toBe('Projects/Alpha');
	});

	it('preselects per default folder mode', () => {
		const rootInside = makeProjectTree();
		const currentModal = makeModal(makeApp(rootInside, 'Projects/Alpha/Sub/active.md'), 'currentFolder');
		currentModal.projects = currentModal.buildProjectOptions();
		expect(currentModal.determinePreselection()?.id).toBe('current-folder');
		expect(currentModal.determinePreselection('currentFolder')?.path).toBe('Projects/Alpha/Sub');

		const inboxModal = makeModal(makeApp(rootInside, 'Projects/Alpha/Sub/active.md'), 'inbox');
		inboxModal.projects = inboxModal.buildProjectOptions();
		expect(inboxModal.determinePreselection()?.id).toBe('inbox');
		expect(inboxModal.determinePreselection('inbox')?.path).toBe('Inbox/2026');

		const preferInside = makeModal(makeApp(rootInside, 'Projects/Alpha/Sub/active.md'), 'preferCurrentProject');
		preferInside.projects = preferInside.buildProjectOptions();
		expect(preferInside.determinePreselection()?.id).toBe('Alpha');

		const rootOutside = makeProjectTree();
		const preferOutside = makeModal(makeApp(rootOutside, 'Other/note.md'), 'preferCurrentProject');
		preferOutside.projects = preferOutside.buildProjectOptions();
		expect(preferOutside.determinePreselection()?.id).toBe('current-folder');

		const defaultModal = makeModal(makeApp(rootOutside, 'Projects/Alpha/Sub/active.md'));
		defaultModal.projects = defaultModal.buildProjectOptions();
		expect(defaultModal.pendingDefaultFolder).toBe('currentFolder');
		expect(defaultModal.determinePreselection()?.id).toBe('current-folder');
		expect(defaultModal.normalizeDefaultFolder('bogus')).toBe('currentFolder');
	});

	it('resolves last selected folder by project path/id and synthetic id, falling back to current folder', () => {
		const root = makeProjectTree();
		const app = makeApp(root, 'Projects/Alpha/Sub/active.md');

		const byPath = makeModal(app, 'lastSelectedFolder', { id: 'Beta', path: 'Projects/Beta' });
		byPath.projects = byPath.buildProjectOptions();
		expect(byPath.determinePreselection()?.id).toBe('Beta');

		const byId = makeModal(app, 'lastSelectedFolder', { id: 'Alpha', path: 'Old/Alpha' });
		byId.projects = byId.buildProjectOptions();
		expect(byId.determinePreselection()?.id).toBe('Alpha');

		const inbox = makeModal(app, 'lastSelectedFolder', { id: 'inbox', path: 'Inbox/2025' });
		inbox.projects = inbox.buildProjectOptions();
		expect(inbox.determinePreselection()?.id).toBe('inbox');
		expect(inbox.determinePreselection()?.path).toBe('Inbox/2026');

		const current = makeModal(app, 'lastSelectedFolder', { id: 'current-folder', path: 'Elsewhere/2025' });
		current.projects = current.buildProjectOptions();
		expect(current.determinePreselection()?.id).toBe('current-folder');
		expect(current.determinePreselection()?.path).toBe('Projects/Alpha/Sub');

		const stale = makeModal(app, 'lastSelectedFolder', { id: 'Ghost', path: 'Projects/Ghost' });
		stale.projects = stale.buildProjectOptions();
		expect(stale.determinePreselection()?.id).toBe('current-folder');

		const none = makeModal(app, 'lastSelectedFolder', null);
		none.projects = none.buildProjectOptions();
		expect(none.determinePreselection()?.id).toBe('current-folder');
	});

	it('uses the configured fallback only when the preferred folder cannot be determined', () => {
		const root = makeProjectTree();
		const app = makeApp(root, 'Projects/Alpha/Sub/active.md');

		const staleInbox = makeModal(app, 'lastSelectedFolder', { id: 'Ghost', path: 'Projects/Ghost' }, undefined, 'inbox');
		staleInbox.projects = staleInbox.buildProjectOptions();
		expect(staleInbox.determinePreselection()?.id).toBe('inbox');
		expect(staleInbox.determinePreselection()?.path).toBe('Inbox/2026');

		const noneInbox = makeModal(app, 'lastSelectedFolder', null, undefined, 'inbox');
		noneInbox.projects = noneInbox.buildProjectOptions();
		expect(noneInbox.determinePreselection()?.id).toBe('inbox');
		expect(noneInbox.determinePreselection()?.path).toBe('Inbox/2026');

		const validInbox = makeModal(app, 'lastSelectedFolder', { id: 'Beta', path: 'Projects/Beta' }, undefined, 'inbox');
		validInbox.projects = validInbox.buildProjectOptions();
		expect(validInbox.determinePreselection()?.id).toBe('Beta');

		const rootOutside = makeProjectTree();
		const preferOutsideInbox = makeModal(makeApp(rootOutside, 'Other/note.md'), 'preferCurrentProject', null, undefined, 'inbox');
		preferOutsideInbox.projects = preferOutsideInbox.buildProjectOptions();
		expect(preferOutsideInbox.determinePreselection()?.id).toBe('inbox');
		expect(preferOutsideInbox.determinePreselection()?.path).toBe('Inbox/2026');

		const preferOutsideCurrent = makeModal(makeApp(rootOutside, 'Other/note.md'), 'preferCurrentProject', null, undefined, 'currentFolder');
		preferOutsideCurrent.projects = preferOutsideCurrent.buildProjectOptions();
		expect(preferOutsideCurrent.determinePreselection()?.id).toBe('current-folder');
		expect(preferOutsideCurrent.determinePreselection()?.path).toBe('Other');

		const preferInsideInbox = makeModal(app, 'preferCurrentProject', null, undefined, 'inbox');
		preferInsideInbox.projects = preferInsideInbox.buildProjectOptions();
		expect(preferInsideInbox.determinePreselection()?.id).toBe('Alpha');

		const noActiveRoot = makeProjectTree();
		const preferNoActiveInbox = makeModal(makeApp(noActiveRoot), 'preferCurrentProject', null, undefined, 'inbox');
		preferNoActiveInbox.projects = preferNoActiveInbox.buildProjectOptions();
		expect(preferNoActiveInbox.determinePreselection()?.id).toBe('inbox');
		expect(preferNoActiveInbox.determinePreselection()?.path).toBe('Inbox/2026');

		const invalidFallback = makeModal(app, 'lastSelectedFolder', null, undefined, 'bogus' as unknown as CategorizedNoteFallbackFolder);
		invalidFallback.projects = invalidFallback.buildProjectOptions();
		expect(invalidFallback.normalizeFallbackFolder('bogus')).toBe('currentFolder');
		expect(invalidFallback.normalizeFallbackFolder('inbox')).toBe('inbox');
		expect(invalidFallback.resolveFallbackFolder('bogus' as unknown as CategorizedNoteFallbackFolder)?.id).toBe('current-folder');
		expect(invalidFallback.determinePreselection()?.id).toBe('current-folder');
	});

	it('preselects the expected folder for every mode, fallback, and active-note context', () => {
		const contexts: Array<{ name: string; activePath: string | undefined }> = [
			{ name: 'inside a project folder', activePath: 'Projects/Alpha/Sub/active.md' },
			{ name: 'outside the projects folder', activePath: 'Other/note.md' },
			{ name: 'no active note', activePath: undefined },
		];
		const configs: Array<{
			mode: CategorizedNoteDefaultFolder;
			fallback: CategorizedNoteFallbackFolder;
			expected: Record<string, { id: string; path: string }>;
		}> = [
			{
				mode: 'currentFolder',
				fallback: 'currentFolder',
				expected: {
					'inside a project folder': { id: 'current-folder', path: 'Projects/Alpha/Sub' },
					'outside the projects folder': { id: 'current-folder', path: 'Other' },
					'no active note': { id: 'current-folder', path: '' },
				},
			},
			{
				mode: 'inbox',
				fallback: 'currentFolder',
				expected: {
					'inside a project folder': { id: 'inbox', path: 'Inbox/2026' },
					'outside the projects folder': { id: 'inbox', path: 'Inbox/2026' },
					'no active note': { id: 'inbox', path: 'Inbox/2026' },
				},
			},
			{
				mode: 'lastSelectedFolder',
				fallback: 'currentFolder',
				expected: {
					'inside a project folder': { id: 'current-folder', path: 'Projects/Alpha/Sub' },
					'outside the projects folder': { id: 'current-folder', path: 'Other' },
					'no active note': { id: 'current-folder', path: '' },
				},
			},
			{
				mode: 'lastSelectedFolder',
				fallback: 'inbox',
				expected: {
					'inside a project folder': { id: 'inbox', path: 'Inbox/2026' },
					'outside the projects folder': { id: 'inbox', path: 'Inbox/2026' },
					'no active note': { id: 'inbox', path: 'Inbox/2026' },
				},
			},
			{
				mode: 'preferCurrentProject',
				fallback: 'currentFolder',
				expected: {
					'inside a project folder': { id: 'Alpha', path: 'Projects/Alpha' },
					'outside the projects folder': { id: 'current-folder', path: 'Other' },
					'no active note': { id: 'current-folder', path: '' },
				},
			},
			{
				mode: 'preferCurrentProject',
				fallback: 'inbox',
				expected: {
					'inside a project folder': { id: 'Alpha', path: 'Projects/Alpha' },
					'outside the projects folder': { id: 'inbox', path: 'Inbox/2026' },
					'no active note': { id: 'inbox', path: 'Inbox/2026' },
				},
			},
		];

		for (const context of contexts) {
			for (const config of configs) {
				const root = makeProjectTree();
				const modal = makeModal(makeApp(root, context.activePath), config.mode, null, undefined, config.fallback);
				modal.projects = modal.buildProjectOptions();
				const label = `mode=${config.mode}, fallback=${config.fallback}, context=${context.name}`;
				expect(modal.determinePreselection(), label).toMatchObject(config.expected[context.name]);
			}
		}
	});

	it('only treats direct children of the projects folder as current-project candidates', () => {
		const root = makeProjectTree();
		const projects = root.children.find((child) => child.name === 'Projects');
		if (!projects || !('children' in projects)) throw new Error('expected Projects folder');
		createMockFile('Projects/note.md', projects as TFolder);
		createMockFile('note.md', root);

		const directChild = makeModal(makeApp(root, 'Projects/note.md'), 'preferCurrentProject', null, undefined, 'inbox');
		directChild.projects = directChild.buildProjectOptions();
		expect(directChild.determinePreselection()?.id).toBe('inbox');

		const nested = makeModal(makeApp(root, 'Projects/Alpha/Sub/active.md'), 'preferCurrentProject', null, undefined, 'inbox');
		nested.projects = nested.buildProjectOptions();
		expect(nested.determinePreselection()?.id).toBe('Alpha');

		const vaultRoot = makeModal(makeApp(root, 'note.md'), 'preferCurrentProject', null, undefined, 'inbox');
		vaultRoot.projects = vaultRoot.buildProjectOptions();
		expect(vaultRoot.determinePreselection()?.id).toBe('inbox');
	});

	it('uses top-level folders as projects when the projects folder is not configured', () => {
		const root = makeProjectTree();
		createMockFile('note.md', root);

		const inside = new CategorizedNoteModal(
			makeApp(root, 'Projects/Alpha/Sub/active.md'),
			() => {},
			'',
			'Inbox',
			undefined,
			[],
			() => false,
			'dropdown',
			'preferCurrentProject',
			null,
			undefined,
			'inbox',
		) as unknown as ModalInternals;
		inside.projects = inside.buildProjectOptions();
		expect(inside.determinePreselection()?.id).toBe('Projects');
		expect(inside.determinePreselection()?.path).toBe('Projects');

		const outside = new CategorizedNoteModal(
			makeApp(root, 'note.md'),
			() => {},
			'',
			'Inbox',
			undefined,
			[],
			() => false,
			'dropdown',
			'preferCurrentProject',
			null,
			undefined,
			'inbox',
		) as unknown as ModalInternals;
		outside.projects = outside.buildProjectOptions();
		expect(outside.determinePreselection()?.id).toBe('inbox');
	});

	it('normalizes every valid default and fallback folder value', () => {
		const root = createMockFolder('');
		const modal = new CategorizedNoteModal(makeApp(root), () => {}, 'Projects', 'Inbox') as unknown as ModalInternals;

		for (const mode of ['currentFolder', 'inbox', 'lastSelectedFolder', 'preferCurrentProject'] as const) {
			expect(modal.normalizeDefaultFolder(mode)).toBe(mode);
		}
		expect(modal.normalizeDefaultFolder(undefined)).toBe('currentFolder');
		expect(modal.normalizeDefaultFolder('bogus')).toBe('currentFolder');

		expect(modal.normalizeFallbackFolder('currentFolder')).toBe('currentFolder');
		expect(modal.normalizeFallbackFolder('inbox')).toBe('inbox');
		expect(modal.normalizeFallbackFolder(undefined)).toBe('currentFolder');
		expect(modal.normalizeFallbackFolder('bogus')).toBe('currentFolder');
	});

	it('persists pending mode on successful creation, and last selected only in last mode', async () => {
		const rootInbox = makeProjectTree();
		const onPersistInbox = vi.fn(async () => {});
		const inboxModal = makeModal(makeApp(rootInbox, 'Other/note.md'), 'inbox', null, onPersistInbox);
		inboxModal.projects = inboxModal.buildProjectOptions();
		inboxModal.selectedProject = inboxModal.determinePreselection();
		inboxModal.titleInput = { value: '2026-12-03 Inbox Note' };
		inboxModal.markdownView = { editor: { getValue: () => 'body' } };
		await inboxModal.createNote('foreground');
		expect(onPersistInbox).toHaveBeenCalledWith('inbox', null);

		const rootLast = makeProjectTree();
		const onPersistLast = vi.fn(async () => {});
		const lastModal = makeModal(makeApp(rootLast, 'Other/note.md'), 'lastSelectedFolder', null, onPersistLast);
		lastModal.projects = lastModal.buildProjectOptions();
		lastModal.selectedProject = lastModal.projects.find((option) => option.id === 'Beta') ?? null;
		lastModal.titleInput = { value: '2026-12-03 Last Note' };
		lastModal.markdownView = { editor: { getValue: () => 'body' } };
		await lastModal.createNote('foreground');
		expect(onPersistLast).toHaveBeenCalledWith('lastSelectedFolder', { id: 'Beta', path: 'Projects/Beta' });

		const rootCurrent = makeProjectTree();
		const onPersistCurrent = vi.fn(async () => {});
		const currentModal = makeModal(makeApp(rootCurrent, 'Other/note.md'), 'currentFolder', null, onPersistCurrent);
		currentModal.projects = currentModal.buildProjectOptions();
		currentModal.selectedProject = currentModal.projects.find((option) => option.id === 'Beta') ?? null;
		currentModal.titleInput = { value: '2026-12-03 Current Note' };
		currentModal.markdownView = { editor: { getValue: () => 'body' } };
		await currentModal.createNote('foreground');
		expect(onPersistCurrent).toHaveBeenCalledWith('currentFolder', null);

		const rootPrefer = makeProjectTree();
		const onPersistPrefer = vi.fn(async () => {});
		const preferModal = makeModal(makeApp(rootPrefer, 'Projects/Alpha/Sub/active.md'), 'preferCurrentProject', null, onPersistPrefer);
		preferModal.projects = preferModal.buildProjectOptions();
		preferModal.selectedProject = preferModal.determinePreselection();
		preferModal.titleInput = { value: '2026-12-03 Prefer Note' };
		preferModal.markdownView = { editor: { getValue: () => 'body' } };
		await preferModal.createNote('foreground');
		expect(onPersistPrefer).toHaveBeenCalledWith('preferCurrentProject', null);
	});

	it('does not persist when note creation fails', async () => {
		const root = makeProjectTree();
		const app = makeApp(root, 'Other/note.md') as unknown as App & { create: ReturnType<typeof vi.fn> };
		app.create.mockRejectedValueOnce(new Error('create failed'));
		const onPersist = vi.fn(async () => {});
		const modal = makeModal(app, 'inbox', null, onPersist);
		modal.projects = modal.buildProjectOptions();
		modal.selectedProject = modal.determinePreselection();
		modal.titleInput = { value: '2026-12-03 Failing Note' };
		modal.markdownView = { editor: { getValue: () => 'body' } };
		await modal.createNote('foreground');
		expect(onPersist).not.toHaveBeenCalled();
	});

	it('opens the created note in a foreground or background tab depending on the target', async () => {
		const notesPath = 'Projects/Beta/2026-12-03 Target Note.md';
		const createModal = () => {
			const root = makeProjectTree();
			const app = makeApp(root, 'Other/note.md') as unknown as App & {
				getLeaf: ReturnType<typeof vi.fn>;
				openFile: ReturnType<typeof vi.fn>;
				setActiveLeaf: ReturnType<typeof vi.fn>;
			};
			const modal = makeModal(app);
			modal.projects = modal.buildProjectOptions();
			modal.selectedProject = modal.projects.find((option) => option.id === 'Beta') ?? null;
			modal.titleInput = { value: '2026-12-03 Target Note' };
			modal.markdownView = { editor: { getValue: () => 'body' } };
			return { app, modal };
		};

		const foreground = createModal();
		await foreground.modal.createNote('foreground');
		expect(foreground.app.getLeaf).toHaveBeenCalledWith('tab');
		expect(foreground.app.openFile).toHaveBeenCalledTimes(1);
		const [foregroundFile, foregroundState] = foreground.app.openFile.mock.calls[0] as [TFile, { active: boolean }];
		expect(foregroundFile.path).toBe(notesPath);
		expect(foregroundState).toEqual({ active: true });
		expect(foreground.app.setActiveLeaf).not.toHaveBeenCalled();

		const background = createModal();
		const previousLeaf = { id: 'previous-leaf' };
		background.modal.previousActiveLeaf = previousLeaf;
		await background.modal.createNote('background');
		expect(background.app.getLeaf).toHaveBeenCalledWith('tab');
		expect(background.app.openFile).toHaveBeenCalledTimes(1);
		const [backgroundFile, backgroundState] = background.app.openFile.mock.calls[0] as [TFile, { active: boolean }];
		expect(backgroundFile.path).toBe(notesPath);
		expect(backgroundState).toEqual({ active: false });
		expect(background.app.setActiveLeaf).toHaveBeenCalledWith(previousLeaf, { focus: false });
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
