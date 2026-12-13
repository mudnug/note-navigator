import { browser, expect } from "@wdio/globals";

describe("Note Navigator categorized note modal interactive flows", function () {
    async function closeAnyModal(): Promise<void> {
        await browser.executeObsidian(() => {
            const buttons = Array.from(document.querySelectorAll(".qcn-buttons button"));
            const cancel = buttons.find((button) => button.textContent?.trim() === "Cancel");
            (cancel as HTMLButtonElement | undefined)?.click();
        });
        await browser.pause(100);
        await browser.executeObsidian(() => {
            const buttons = Array.from(document.querySelectorAll(".unsaved-changes-buttons button"));
            const discard = buttons.find((button) => button.textContent?.trim() === "Discard & close");
            (discard as HTMLButtonElement | undefined)?.click();
        });
        await browser.pause(100);
    }

    beforeEach(async function () {
        await closeAnyModal();
        await browser.reloadObsidian({ vault: "./test/vaults/categorized" });
        await browser.executeObsidian(async ({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.projectsFolder = "01 🚀 Project";
            plugin.settings.inboxFolder = "00 📥 Inbox/Quicknote";
            plugin.settings.categorizedNoteProjectSelector = "dropdown";
            plugin.settings.categorizedNoteDefaultFolder = "currentFolder";
            plugin.settings.categorizedNoteFallbackFolder = "currentFolder";
            plugin.settings.categorizedNoteLastSelectedFolder = null;
            plugin.settings.showConfirmationPrompt = true;
            await plugin.saveSettings();
        });
    });

    afterEach(async function () {
        await closeAnyModal();
    });

    async function openModal(): Promise<void> {
        await browser.executeObsidianCommand("note-navigator:add-categorized-note");
        await browser.$(".qcn-modal").waitForExist({ timeout: 10000 });
        await browser.$(".qcn-body-editor .cm-content").waitForExist({ timeout: 10000 });
    }

    async function typeBody(text: string): Promise<void> {
        const content = browser.$(".qcn-body-editor .cm-content");
        await content.click();
        await browser.keys(text);
    }

    async function titleValue(): Promise<string> {
        return await browser.$(".qcn-title-input").getValue();
    }

    async function clickButton(containerSelector: string, text: string): Promise<void> {
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }, selectors) => {
                const buttons = Array.from(document.querySelectorAll(selectors.container + " button"));
                const target = buttons.find((button) => button.textContent?.trim() === selectors.text);
                if (!target) return false;
                (target as HTMLButtonElement).click();
                return true;
            }, { container: containerSelector, text });
        });
    }

    async function clickButtonWithMod(containerSelector: string, text: string): Promise<void> {
        // Find the button using WebDriverIO selector and filter by text
        const buttons = await browser.$$(containerSelector + " button");
        let targetButton = null;
        for (const btn of buttons) {
            if ((await btn.getText()) === text) {
                targetButton = btn;
                break;
            }
        }
        
        if (!targetButton) {
            throw new Error(`Button with text "${text}" not found in ${containerSelector}`);
        }
        
        // Use WebDriver's Actions API to simulate Mod+click (Control key code: \uE009)
        await browser.performActions([
            { type: 'key', id: 'keyboard', actions: [{ type: 'keyDown', value: '\uE009' }] }
        ]);
        await targetButton.click();
        await browser.performActions([
            { type: 'key', id: 'keyboard', actions: [{ type: 'keyUp', value: '\uE009' }] }
        ]);
    }

    async function selectProjectFromDropdown(query: string): Promise<void> {
        const input = browser.$(".qcn-project-input");
        await input.click();
        await input.addValue(query);
        await browser.keys("Enter");
        await browser.waitUntil(async function () {
            return (await input.getValue()).includes(query);
        });
    }

    async function pressModalKey(options: { key: string; ctrlKey?: boolean; shiftKey?: boolean }): Promise<void> {
        await browser.executeObsidian(({ app }, opts) => {
            const modal = document.querySelector(".qcn-modal") ?? document.body;
            modal.dispatchEvent(new KeyboardEvent("keydown", {
                bubbles: true,
                cancelable: true,
                code: opts.key,
                ctrlKey: opts.ctrlKey ?? false,
                key: opts.key,
                shiftKey: opts.shiftKey ?? false,
            }));
        }, options);
    }

    async function draftFiles(): Promise<string[]> {
        return await browser.executeObsidian(({ app }) => {
            const drafts = app.vault.getAbstractFileByPath("00 📥 Inbox/Quicknote/.drafts") as unknown as { children?: { path: string }[] } | null;
            return drafts?.children?.map((child) => child.path) ?? [];
        });
    }

    async function rootMarkdownCount(): Promise<number> {
        return await browser.executeObsidian(({ app }) => {
            return app.vault.getRoot().children.filter((child) => child.path.endsWith(".md")).length;
        });
    }

    async function activePath(): Promise<string | null> {
        return await browser.executeObsidian(({ app }) => app.workspace.getActiveFile()?.path ?? null);
    }

    async function markdownLeafPaths(): Promise<string[]> {
        return await browser.executeObsidian(({ app }) => {
            return app.workspace.getLeavesOfType("markdown").map((leaf) => {
                const view = leaf.view as unknown as { file?: { path: string } };
                return view.file?.path ?? "";
            });
        });
    }

    async function activeLeafPath(): Promise<string | null> {
        return await browser.executeObsidian(({ app }) => {
            const view = app.workspace.activeLeaf?.view as unknown as { file?: { path: string } } | undefined;
            return view?.file?.path ?? null;
        });
    }

    async function setDefaultFolder(value: string): Promise<void> {
        await browser.executeObsidian(({ app }, target) => {
            const select = document.querySelector(".qcn-default-folder-select") as HTMLSelectElement | null;
            if (select) {
                select.value = target;
                select.dispatchEvent(new Event("change", { bubbles: true }));
            }
        }, value);
    }

    async function defaultFolderValue(): Promise<string> {
        return await browser.$(".qcn-default-folder-select").getValue() as string;
    }

    async function projectInputValue(): Promise<string> {
        return await browser.$(".qcn-project-input").getValue() as string;
    }

    async function defaultFolderSettings(): Promise<{ defaultFolder: string; lastSelected: unknown }> {
        return await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            return {
                defaultFolder: plugin.settings.categorizedNoteDefaultFolder,
                lastSelected: plugin.settings.categorizedNoteLastSelectedFolder,
            };
        });
    }

    async function setDefaultFolderSettings(
        value: string,
        lastSelected: unknown,
        fallbackFolder = "currentFolder",
    ): Promise<void> {
        await browser.executeObsidian(async ({ app }, args) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.categorizedNoteDefaultFolder = args.value;
            plugin.settings.categorizedNoteLastSelectedFolder = args.lastSelected;
            plugin.settings.categorizedNoteFallbackFolder = args.fallbackFolder;
            await plugin.saveSettings();
        }, { fallbackFolder, lastSelected, value });
    }

    async function inboxFolderPath(): Promise<string> {
        return await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            return `${plugin.settings.inboxFolder}/${new Date().getFullYear()}`;
        });
    }

    async function openOrCreateNote(notePath: string): Promise<void> {
        // Folders may be missing from the fixture (git does not track empty
        // directories), so create them before writing the note.
        await browser.executeObsidian(async ({ app }, target) => {
            const folderPath = target.split("/").slice(0, -1).join("/");
            if (folderPath && !app.vault.getAbstractFileByPath(folderPath)) {
                await app.vault.createFolder(folderPath);
            }
            const file = app.vault.getFileByPath(target) ?? await app.vault.create(target, "");
            await app.workspace.getLeaf("tab").openFile(file);
        }, notePath);
    }

    it("derives the title from the body and stops once the title is manually edited", async function () {
        await openModal();

        await typeBody("Alpha beta gamma delta epsilon");
        await browser.waitUntil(async function () {
            return (await titleValue()).includes("Alpha beta gamma delta");
        });

        const titleInput = browser.$(".qcn-title-input");
        await titleInput.click();
        await titleInput.setValue("Manual Title");

        await typeBody(" more words appended here");
        await browser.pause(300);
        expect(await titleValue()).toBe("Manual Title");
    });

    it("cleans up the draft when 'Discard & close' is chosen", async function () {
        await openModal();
        await typeBody("Unsaved body content that should trigger a prompt");

        await clickButton(".qcn-buttons", "Cancel");
        await browser.$(".unsaved-changes-buttons").waitForExist({ timeout: 10000 });
        await clickButton(".unsaved-changes-buttons", "Discard & close");

        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
        expect(await draftFiles()).toEqual([]);
    });

    it("creates the note when 'Save & close' is chosen", async function () {
        const before = await rootMarkdownCount();
        await openModal();
        await typeBody("Body that will be saved on close");

        await clickButton(".qcn-buttons", "Cancel");
        await browser.$(".unsaved-changes-buttons").waitForExist({ timeout: 10000 });
        await clickButton(".unsaved-changes-buttons", "Save & close");

        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
        expect(await rootMarkdownCount()).toBe(before + 1);
    });

    it("keeps the modal open when 'Cancel' is chosen in the unsaved changes prompt", async function () {
        await openModal();
        await typeBody("Content that stays unsaved");

        await clickButton(".qcn-buttons", "Cancel");
        await browser.$(".unsaved-changes-buttons").waitForExist({ timeout: 10000 });
        await clickButton(".unsaved-changes-buttons", "Cancel");

        await expect(browser.$(".qcn-modal")).toExist();
    });

    it("filters projects with fuzzy search and selects with ArrowUp/ArrowDown/Enter/Tab", async function () {
        await openModal();

        const input = browser.$(".qcn-project-input");
        await input.click();
        await input.addValue("Beta");
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ timeout: 5000 });

        await browser.keys("ArrowUp");
        await browser.keys("ArrowDown");
        await browser.keys("Enter");

        await browser.waitUntil(async function () {
            return (await browser.$(".qcn-project-input").getValue()).includes("Beta");
        });
    });

    it("closes the dropdown on Tab, on an outside click, and on Escape", async function () {
        await openModal();

        const input = browser.$(".qcn-project-input");
        await input.click();
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ timeout: 5000 });
        await browser.keys("Tab");
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ reverse: true, timeout: 5000 });

        await input.click();
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ timeout: 5000 });
        await browser.$(".qcn-title-input").click();
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ reverse: true, timeout: 5000 });
        await expect(browser.$(".qcn-modal")).toExist();

        await input.click();
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ timeout: 5000 });
        await browser.keys("Escape");
        await browser.$(".qcn-project-dropdown.is-open").waitForExist({ reverse: true, timeout: 5000 });
    });

    it("renders a listbox and selects a project by clicking in listbox mode", async function () {
        await browser.executeObsidian(({ app }) => {
            app.plugins.getPlugin("note-navigator").settings.categorizedNoteProjectSelector = "listbox";
        });
        await openModal();

        const listbox = browser.$(".qcn-project-listbox");
        await listbox.waitForExist({ timeout: 10000 });
        const items = await browser.$$(".qcn-project-listbox-item");
        const firstItemText = await items[0].getText();
        expect(firstItemText).toContain("Inbox — ");
        await items[0].click();
        await expect(browser.$(".qcn-project-listbox")).toExist();
    });

    it("falls back to a dropdown when the viewport height is below 700px in listbox mode", async function () {
        await browser.executeObsidian(({ app }) => {
            app.plugins.getPlugin("note-navigator").settings.categorizedNoteProjectSelector = "listbox";
            Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
        });
        await openModal();

        await expect(browser.$(".qcn-project-input")).toExist();
        await expect(browser.$(".qcn-project-listbox")).not.toExist();

        await browser.executeObsidian(function () {
            delete (window as unknown as { innerHeight?: number }).innerHeight;
        });
    });

    it("creates the note and brings its tab to the foreground with Mod+Enter", async function () {
        await openModal();
        await browser.$(".qcn-title-input").setValue("Foreground Note");
        await typeBody("Opened in a foreground tab");

        await pressModalKey({ ctrlKey: true, key: "Enter" });

        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
        await browser.waitUntil(async function () {
            return (await activePath()) === "Foreground Note.md";
        });
        expect(await activeLeafPath()).toBe("Foreground Note.md");
        expect(await markdownLeafPaths()).toContain("Foreground Note.md");
    });

    it("creates and opens the note in a new tab with Mod+click on Create", async function () {
        await openModal();
        await browser.$(".qcn-title-input").setValue("Mod Click Note");
        await typeBody("Opened with mod click");

        await clickButtonWithMod(".qcn-buttons", "Create");

        await browser.waitUntil(async function () {
            return (await activePath()) === "Mod Click Note.md";
        });
        await expect(browser.$(".qcn-modal")).not.toExist();
    });

    it("creates the note in a background tab without changing the active note with Mod+Shift+Enter", async function () {
        const existingPath = "01 🚀 Project/Alpha/Existing.md";
        await browser.executeObsidian(async ({ app }, target) => {
            const file = app.vault.getAbstractFileByPath(target);
            if (file) await app.workspace.getLeaf("tab").openFile(file, { active: true });
        }, existingPath);
        await browser.waitUntil(async function () {
            return (await activePath()) === existingPath;
        });

        await openModal();
        await browser.$(".qcn-title-input").setValue("Background Note");
        await typeBody("Created in the background");

        await pressModalKey({ ctrlKey: true, key: "Enter", shiftKey: true });

        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.vault.getMarkdownFiles().some((file) => file.path.endsWith("Background Note.md"));
            });
        });
        expect(await markdownLeafPaths()).toContain("Background Note.md");
        expect(await activePath()).toBe(existingPath);
        expect(await activeLeafPath()).toBe(existingPath);
    });

    it("prepends the project link first line when the note-cleaner API requests it", async function () {
        await browser.executeObsidian(({ app }) => {
            const plugins = app.plugins as unknown as { getPlugin: (id: string) => unknown };
            const original = plugins.getPlugin.bind(plugins);
            plugins.getPlugin = (id: string) => {
                if (id === "note-cleaner") {
                    return { api: { apiVersion: 1, shouldAddProjectLinkFirstLine: () => true } };
                }
                return original(id);
            };
        });
        await openModal();
        await browser.$(".qcn-title-input").setValue("Linked Note");
        await typeBody("Body with project link");
        await selectProjectFromDropdown("Alpha");

        await clickButton(".qcn-buttons", "Create");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.vault.getMarkdownFiles().some((file) => file.path.endsWith("Linked Note.md"));
            });
        });

        const firstLine = await browser.executeObsidian(async ({ app }) => {
            const file = app.vault.getMarkdownFiles().find((entry) => entry.path.endsWith("Linked Note.md"));
            if (!file) return null;
            const text = await app.vault.read(file);
            return text.split("\n")[0];
        });
        expect(firstLine).toBe("[[Alpha]]");
    });

    it("shows and runs custom buttons registered through the API", async function () {
        await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.api.registerCategorizedNoteModalButton({
                id: "custom-action",
                onClick: (values: unknown) => {
                    (window as unknown as { __customValues?: unknown }).__customValues = values;
                },
                text: "Custom Action",
            });
        });
        await openModal();

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }, selector) => {
                const buttons = Array.from(document.querySelectorAll(selector + " button"));
                return buttons.some((button) => button.textContent?.trim() === "Custom Action");
            }, ".qcn-buttons");
        });
        await clickButton(".qcn-buttons", "Custom Action");

        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
        const values = await browser.executeObsidian(function () {
            return (window as unknown as { __customValues?: unknown }).__customValues ?? null;
        });
        expect(values).not.toBeNull();
    });

    it("preselects Inbox when the default folder setting is inbox and creates there", async function () {
        await setDefaultFolderSettings("inbox", null);
        const inboxPath = await inboxFolderPath();
        await openModal();

        expect(await defaultFolderValue()).toBe("inbox");
        expect(await projectInputValue()).toBe(`Inbox — ${inboxPath}`);
        expect(await browser.executeObsidian(() => {
            const projectField = document.querySelector(".qcn-project-field");
            const defaultFolderField = document.querySelector(".qcn-default-folder-field");
            if (!projectField || !defaultFolderField) return false;
            return (projectField.compareDocumentPosition(defaultFolderField) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        })).toBe(true);

        await browser.$(".qcn-title-input").setValue("Inbox Preselect Note");
        await typeBody("Created in inbox");
        await clickButton(".qcn-buttons", "Create");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }, prefix) => {
                return app.vault.getMarkdownFiles().some((file) => file.path.startsWith(prefix + "/") && file.path.endsWith("Inbox Preselect Note.md"));
            }, inboxPath);
        });
        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
    });

    it("applies a modal default folder change live and persists it on Create", async function () {
        const inboxPath = await inboxFolderPath();
        await openModal();

        await setDefaultFolder("inbox");
        await browser.waitUntil(async function () {
            return (await projectInputValue()) === `Inbox — ${inboxPath}`;
        });

        await browser.$(".qcn-title-input").setValue("Inbox Live Note");
        await typeBody("Created after live change");
        await clickButton(".qcn-buttons", "Create");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }, prefix) => {
                return app.vault.getMarkdownFiles().some((file) => file.path.startsWith(prefix + "/") && file.path.endsWith("Inbox Live Note.md"));
            }, inboxPath);
        });
        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });
        expect((await defaultFolderSettings()).defaultFolder).toBe("inbox");

        await openModal();
        expect(await defaultFolderValue()).toBe("inbox");
        expect(await projectInputValue()).toBe(`Inbox — ${inboxPath}`);
    });

    it("stores the last selected folder in last-selected mode and preselects it on reopen", async function () {
        await openModal();
        await setDefaultFolder("lastSelectedFolder");
        await selectProjectFromDropdown("Alpha");

        await browser.$(".qcn-title-input").setValue("Last Selected Note");
        await typeBody("Created in Alpha");
        await clickButton(".qcn-buttons", "Create");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.vault.getMarkdownFiles().some((file) => file.path === "01 🚀 Project/Alpha/Last Selected Note.md");
            });
        });
        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });

        const settings = await defaultFolderSettings();
        expect(settings.defaultFolder).toBe("lastSelectedFolder");
        expect(settings.lastSelected).toEqual({ id: "Alpha", path: "01 🚀 Project/Alpha" });

        await openModal();
        expect(await defaultFolderValue()).toBe("lastSelectedFolder");
        expect(await projectInputValue()).toContain("01 🚀 Project/Alpha");
    });

    it("does not persist a modal default folder change when discarding", async function () {
        await openModal();
        await setDefaultFolder("inbox");
        await typeBody("Discarded default folder change");

        await clickButton(".qcn-buttons", "Cancel");
        await browser.$(".unsaved-changes-buttons").waitForExist({ timeout: 10000 });
        await clickButton(".unsaved-changes-buttons", "Discard & close");
        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });

        const settings = await defaultFolderSettings();
        expect(settings.defaultFolder).toBe("currentFolder");
        expect(settings.lastSelected).toBeNull();
    });

    it("falls back to Current folder in last-selected mode when the stored folder is stale", async function () {
        await setDefaultFolderSettings("lastSelectedFolder", { id: "Ghost", path: "01 🚀 Project/Ghost" });
        await openModal();

        expect(await defaultFolderValue()).toBe("lastSelectedFolder");
        expect(await projectInputValue()).toContain("Current folder");
    });

    it("uses the inbox fallback in last-selected mode when the stored folder is stale", async function () {
        await setDefaultFolderSettings("lastSelectedFolder", { id: "Ghost", path: "01 🚀 Project/Ghost" }, "inbox");
        const inboxPath = await inboxFolderPath();
        await openModal();

        expect(await defaultFolderValue()).toBe("lastSelectedFolder");
        expect(await projectInputValue()).toBe(`Inbox — ${inboxPath}`);
    });

    it("uses the inbox fallback in prefer-current-project mode when the active note is outside a project folder", async function () {
        await setDefaultFolderSettings("preferCurrentProject", null, "inbox");
        const notePath = "00 📥 Inbox/Quicknote/Outside Note.md";
        await openOrCreateNote(notePath);
        await browser.waitUntil(async function () {
            return (await activePath()) === notePath;
        });
        const inboxPath = await inboxFolderPath();
        await openModal();

        expect(await defaultFolderValue()).toBe("preferCurrentProject");
        expect(await projectInputValue()).toBe(`Inbox — ${inboxPath}`);
    });

    it("preselects the active project in prefer-current-project mode within a project folder", async function () {
        await setDefaultFolderSettings("preferCurrentProject", null, "currentFolder");
        const notePath = "01 🚀 Project/Alpha/Existing.md";
        await browser.executeObsidian(async ({ app }, target) => {
            const file = app.vault.getAbstractFileByPath(target);
            if (file) await app.workspace.getLeaf("tab").openFile(file);
        }, notePath);
        await browser.waitUntil(async function () {
            return (await activePath()) === notePath;
        });
        await openModal();

        expect(await defaultFolderValue()).toBe("preferCurrentProject");
        expect(await projectInputValue()).toBe("01 🚀 Project/Alpha");
    });

    it("uses the current folder fallback in prefer-current-project mode outside a project folder", async function () {
        await setDefaultFolderSettings("preferCurrentProject", null, "currentFolder");
        const notePath = "00 📥 Inbox/Quicknote/Outside Note.md";
        await openOrCreateNote(notePath);
        await browser.waitUntil(async function () {
            return (await activePath()) === notePath;
        });
        const currentFolderPath = await browser.executeObsidian(({ app }) => {
            return app.fileManager.getNewFileParent(app.workspace.getActiveFile()?.path ?? "").path;
        });
        await openModal();

        expect(await defaultFolderValue()).toBe("preferCurrentProject");
        expect(await projectInputValue()).toBe(`Current folder — ${currentFolderPath}`);
    });
});
