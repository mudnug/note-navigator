import { App, Notice, TFile, TFolder, Vault } from 'obsidian';

import { DeletionHelper } from './deletionHelper';
import { NoteNavigatorSettings } from './settings';
import { FolderSuggester } from './ui';

export class ExternalFileImporter {
	constructor(
		private app: App,
		private settings: NoteNavigatorSettings,
		private deletionHelper: DeletionHelper
	) { }

	async importFile(source: TFile): Promise<void> {
		const folders = [
			this.app.vault.getRoot(),
			...this.app.vault.getAllLoadedFiles().filter((entry): entry is TFolder => entry instanceof TFolder)
		].filter((folder, index, allFolders) => allFolders.indexOf(folder) === index);
		const modal = new FolderSuggester(this.app, folders);
		modal.onSelect = async (destination: TFolder) => {
			const newPath = destination.path ? `${destination.path}/${source.name}` : source.name;
			if (this.app.vault.getAbstractFileByPath(newPath)) {
				new Notice(`A file or folder named ${source.name} already exists in ${destination.path || '/'}.`);
				return;
			}
			if (this.settings.showConfirmationPrompt && !(await this.deletionHelper.confirmExternalFileTrash(source))) return;

			let importedFile: TFile;
			try {
				const data = await this.app.vault.readBinary(source);
				importedFile = await this.app.vault.createBinary(newPath, data);
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				new Notice(`Error importing file: ${message}`);
				return;
			}

			let originalTrashed = false;
			let trashError: unknown;
			try {
				if (this.getTrashOption() !== 'none') {
					await this.app.fileManager.trashFile(source);
				}
			} catch (error) {
				trashError = error;
			}

			try {
				originalTrashed = !(await this.app.vault.adapter.exists(source.path));
			} catch (error) {
				trashError = error;
			}

			if (!originalTrashed) {
				try {
					const systemTrashSucceeded = await this.app.vault.adapter.trashSystem(source.path);
					originalTrashed = systemTrashSucceeded && !(await this.app.vault.adapter.exists(source.path));
					if (!originalTrashed) {
						trashError = new Error(systemTrashSucceeded
							? 'System trash reported success, but the original file still exists.'
							: 'System trash could not move the original file.');
					}
				} catch (error) {
					trashError = error;
				}
			}

			if (originalTrashed) {
				new Notice(`Imported ${source.name} and moved the original to trash.`, 2800);
			} else {
				const message = trashError instanceof Error ? trashError.message : String(trashError);
				new Notice(`Imported ${source.name}, but could not move the original to trash: ${message}`);
			}
			await this.app.workspace.getLeaf().openFile(importedFile);
		};
		modal.open();
	}

	isOutsideVault(file: TFile): boolean {
		const adapter = this.app.vault.adapter as typeof this.app.vault.adapter & {
			getBasePath?: () => string;
			getFullPath?: (path: string) => string;
		};
		if (typeof adapter.getBasePath !== 'function' || typeof adapter.getFullPath !== 'function') return false;

		const basePath = adapter.getBasePath();
		const fullPath = adapter.getFullPath(file.path);
		const isAbsolutePath = (path: string) => /^[a-z]:[\\/]/i.test(path) || path.startsWith('/');
		if (!isAbsolutePath(basePath) || !isAbsolutePath(fullPath)) return false;

		const isWindowsPath = /^[a-z]:[\\/]/i.test(basePath) || /^[a-z]:[\\/]/i.test(fullPath) || /^\\\\/.test(basePath);
		const normalize = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '');
		const normalizedBase = normalize(basePath);
		const normalizedFile = normalize(fullPath);
		const comparableBase = isWindowsPath ? normalizedBase.toLowerCase() : normalizedBase;
		const comparableFile = isWindowsPath ? normalizedFile.toLowerCase() : normalizedFile;
		const basePrefix = comparableBase.endsWith('/') ? comparableBase : `${comparableBase}/`;

		return comparableFile !== comparableBase && !comparableFile.startsWith(basePrefix);
	}

	private getTrashOption(): unknown {
		return (this.app.vault as Vault & { getConfig: (key: string) => unknown }).getConfig('trashOption');
	}
}