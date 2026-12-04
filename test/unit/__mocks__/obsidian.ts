export class TAbstractFile {
	path = '';
	name = '';
	parent: TFolder | null = null;
}

export class TFile extends TAbstractFile {
	basename = '';
	extension = '';
	stat = { ctime: 0, mtime: 0, size: 0 };
}

export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];

	isRoot(): boolean {
		return this.path === '';
	}
}

export const notices: Array<{ message: unknown; duration?: number }> = [];

export class Notice {
	message: unknown;
	duration?: number;

	constructor(message: unknown, duration?: number) {
		this.message = message;
		this.duration = duration;
		notices.push({ message, duration });
	}

	hide(): void {}
}

export class Modal {
	app: unknown;
	contentEl = {
		addClass: () => {},
		createDiv: () => ({}),
		createEl: () => ({}),
		empty: () => {},
	};
	modalEl = {
		addClass: () => {},
		ownerDocument: null,
	};
	scope = {
		register: () => {},
	};
	titleEl = {
		empty: () => {},
		setText: () => {},
	};

	constructor(app: unknown) {
		this.app = app;
	}

	open(): void {}
	close(): void {}
	onOpen(): void {}
	onClose(): void {}
}

export class SuggestModal<T> extends Modal {
	getSuggestions(_query: string): T[] {
		return [];
	}
	renderSuggestion(_value: T, _el: HTMLElement): void {}
	onChooseSuggestion(_item: T, _evt: MouseEvent | KeyboardEvent): void {}
}

export class Plugin {
	app: unknown;
	manifest = { id: 'note-navigator', name: 'Note Navigator', version: '1.0.0' };

	constructor(app?: unknown) {
		this.app = app;
	}

	addCommand(_command: unknown): void {}
	addSettingTab(_tab: unknown): void {}
	loadData(): Promise<unknown> {
		return Promise.resolve({});
	}
	saveData(_data: unknown): Promise<void> {
		return Promise.resolve();
	}
	register(_cb: () => void): void {}
	registerEvent(_ref: unknown): void {}
}

export class PluginSettingTab {
	app: unknown;
	plugin: unknown;
	containerEl = { isConnected: false, empty: () => {} };

	constructor(app: unknown, plugin: unknown) {
		this.app = app;
		this.plugin = plugin;
	}

	getControlValue(_key: string): unknown {
		return undefined;
	}
	setControlValue(_key: string, _value: unknown): Promise<void> {
		return Promise.resolve();
	}
	refreshDomState(): void {}
	update(): void {}
}

export class SettingPage {
	title = '';
	containerEl = {
		empty: () => {},
		createEl: () => ({}),
	};
}

export class Setting {
	settingEl = { addClass: () => {} };
	controlEl = { createSpan: () => ({}) };
	constructor(_containerEl: unknown) {}
	setName(_name: string): this { return this; }
	setDesc(_desc: string): this { return this; }
	addButton(_cb: (btn: unknown) => void): this { return this; }
	addDropdown(_cb: (dd: unknown) => void): this { return this; }
	addToggle(_cb: (t: unknown) => void): this { return this; }
}

export class MarkdownView {
	containerEl = {};
	editor = {
		focus: () => {},
		getValue: () => '',
	};
	constructor(_leaf: unknown) {}
	setViewData(_data: string, _clear: boolean): void {}
}

export const Platform = {
	isMacOS: false,
};

export function normalizePath(path: string): string {
	return path
		.replace(/\\/g, '/')
		.replace(/\/+/g, '/')
		.replace(/^\/+|\/+$/g, '');
}

export function prepareFuzzySearch(query: string): (text: string) => { score: number } | null {
	const q = query.toLowerCase();
	return (text: string) => (text.toLowerCase().includes(q) ? { score: 0 } : null);
}
