import { TAbstractFile, TFile, TFolder } from 'obsidian';

export function createMockFolder(path: string, parent: TFolder | null = null): TFolder {
	const folder = new TFolder();
	folder.path = path;
	folder.name = path ? path.split('/').pop() ?? '' : '';
	folder.parent = parent;
	folder.children = [];
	if (parent) {
		parent.children.push(folder);
	}
	return folder;
}

export function createMockFile(
	path: string,
	parent: TFolder | null = null,
	stat: Partial<{ ctime: number; mtime: number; size: number }> = {},
): TFile {
	const file = new TFile();
	file.path = path;
	const name = path.split('/').pop() ?? '';
	file.name = name;
	const dotIndex = name.lastIndexOf('.');
	file.basename = dotIndex > 0 ? name.slice(0, dotIndex) : name;
	file.extension = dotIndex > 0 ? name.slice(dotIndex + 1) : '';
	file.parent = parent;
	file.stat = {
		ctime: stat.ctime ?? 0,
		mtime: stat.mtime ?? 0,
		size: stat.size ?? 0,
	};
	if (parent) {
		parent.children.push(file);
	}
	return file;
}

export function indexVaultTree(root: TFolder): Map<string, TAbstractFile> {
	const map = new Map<string, TAbstractFile>();
	const visit = (entry: TAbstractFile) => {
		map.set(entry.path, entry);
		if (entry instanceof TFolder) {
			for (const child of entry.children) {
				visit(child);
			}
		}
	};
	visit(root);
	return map;
}
