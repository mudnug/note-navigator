import { describe, expect, it } from 'vitest';
import type { App } from 'obsidian';

import { DeletionHelper } from '../../src/deletionHelper';
import { ExternalFileImporter } from '../../src/externalFileImporter';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { createMockFile } from './helpers';

function makeImporter(basePath?: string, fullPath?: string) {
	const adapter = basePath !== undefined && fullPath !== undefined
		? {
			getBasePath: () => basePath,
			getFullPath: () => fullPath,
		}
		: {};
	const app = { vault: { adapter } } as unknown as App;
	const deletionHelper = new DeletionHelper(app, DEFAULT_SETTINGS);
	return new ExternalFileImporter(app, DEFAULT_SETTINGS, deletionHelper);
}

describe('ExternalFileImporter.isOutsideVault', () => {
	it('returns false when adapter lacks getBasePath or getFullPath', () => {
		const importer = makeImporter();
		expect(importer.isOutsideVault(createMockFile('note.md'))).toBe(false);
	});

	it('returns false for files inside the vault on Windows (case-insensitive)', () => {
		const importer = makeImporter('C:\\Users\\Test\\Vault\\', 'c:\\users\\test\\vault\\Folder\\note.md');
		expect(importer.isOutsideVault(createMockFile('Folder/note.md'))).toBe(false);
	});

	it('returns true for files outside the vault on Windows', () => {
		const importer = makeImporter('C:\\Users\\Test\\Vault', 'C:\\Users\\Test\\Vault2\\note.md');
		expect(importer.isOutsideVault(createMockFile('note.md'))).toBe(true);
	});

	it('handles POSIX paths correctly', () => {
		const inside = makeImporter('/home/user/vault', '/home/user/vault/sub/note.md');
		expect(inside.isOutsideVault(createMockFile('sub/note.md'))).toBe(false);

		const outside = makeImporter('/home/user/vault', '/tmp/other/note.md');
		expect(outside.isOutsideVault(createMockFile('note.md'))).toBe(true);
	});

	it('returns false when paths are not absolute', () => {
		const importer = makeImporter('relative/vault', '/abs/path/note.md');
		expect(importer.isOutsideVault(createMockFile('note.md'))).toBe(false);
	});
});
