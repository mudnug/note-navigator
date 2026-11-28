import { App, Modal, SuggestModal, TFolder } from 'obsidian';

export class ConfirmationSection {
    heading: string;
    lines: string[];

    constructor(heading: string, lines: string[]) {
        this.heading = heading;
        this.lines = lines;
    }
}

export class ConfirmationDialog {
    app: App;
    header: string;
    sections: ConfirmationSection[];
    confirmButtonText: string;

    constructor(app: App, header: string, sections: ConfirmationSection[], confirmButtonText = 'Delete') {
        this.app = app;
        this.header = header;
        this.sections = sections;
        this.confirmButtonText = confirmButtonText;
    }

    async show(): Promise<boolean> {
        return new Promise((resolve) => {
            const modal = this.createModal(resolve);
            modal.open();
        });
    }

    private createModal(resolve: (value: boolean) => void): Modal {
        const modal = new Modal(this.app);
        let settled = false;
        const settle = (value: boolean) => {
            if (settled) return;
            settled = true;
            resolve(value);
        };
        modal.onClose = () => settle(false);
        modal.contentEl.addClass("note-navigator-confirmation");
        modal.titleEl.setText(this.header);

        this.sections.forEach(section => {
            const headingItem = modal.contentEl.createDiv({ text: section.heading });
            headingItem.addClass("section-heading");

            const list = modal.contentEl.createEl("ul");
            section.lines.forEach(line => {
                list.createEl("li", { text: line });
            });
        });

        const buttonContainer = modal.contentEl.createDiv("note-navigator-button-container");

        const cancelButton = buttonContainer.createEl("button", { text: "Cancel" });
        cancelButton.onclick = () => {
            settle(false);
            modal.close();
        };

        const confirmButton = buttonContainer.createEl("button", { cls: "mod-warning", text: this.confirmButtonText });
        confirmButton.onclick = () => {
            settle(true);
            modal.close();
        };

        return modal;
    }
}

export class FolderSuggester extends SuggestModal<TFolder> {
    constructor(app: App, private folders: TFolder[]) {
        super(app);
    }

    getSuggestions(query: string): TFolder[] {
        return this.folders.filter(folder => folder.path.toLowerCase().includes(query.toLowerCase()));
    }

    renderSuggestion(folder: TFolder, el: HTMLElement): void {
        el.setText(folder.path || '/');
    }

    onChooseSuggestion(folder: TFolder, _evt: MouseEvent | KeyboardEvent): void {
        void this.onSelect(folder);
    }

    onSelect: (folder: TFolder) => Promise<void> = async () => { };
}
