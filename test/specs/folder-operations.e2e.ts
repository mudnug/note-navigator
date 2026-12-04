import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator folder operations", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/folders" });
        await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.navigationScope = "entireVault";
            plugin.settings.removeEmptyFolders = false;
            plugin.settings.showConfirmationPrompt = false;
        });
    });

    async function selectSuggestedFolder(folderName: string): Promise<void> {
        const input = browser.$(".modal-container input");
        await input.waitForExist();
        await input.waitForDisplayed();
        await input.click();
        await input.setValue(folderName);
        await browser.waitUntil(async () => {
            const selected = browser.$(".modal-container .suggestion-item.is-selected");
            return (await selected.isExisting()) && (await selected.getText()).includes(folderName);
        });
        await browser.keys("Enter");
    }

    it("moves the current file to another folder and navigates to the next note", async function () {
        await obsidianPage.openFile("Folder A/Note A.md");

        await browser.executeObsidianCommand("note-navigator:move-and-navigate");
        await selectSuggestedFolder("Folder B");

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Folder B/Note B.md";
        });

        const movedExists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Folder B/Note A.md");
        });
        expect(movedExists).toBe(true);

        const originalExists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Folder A/Note A.md");
        });
        expect(originalExists).toBe(false);
    });

    it("cancelling the move keeps the file in place", async function () {
        await obsidianPage.openFile("Folder A/Note A.md");

        await browser.executeObsidianCommand("note-navigator:move-and-navigate");

        const input = browser.$(".modal-container input");
        await input.waitForExist();
        await browser.keys("Escape");

        await browser.$(".modal-container .modal").waitForExist({ reverse: true, timeout: 10000 });

        const stillExists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Folder A/Note A.md");
        });
        expect(stillExists).toBe(true);
    });

    it("moves the parent folder and navigates to the next note", async function () {
        await obsidianPage.openFile("Folder A/Note A.md");

        await browser.executeObsidianCommand("note-navigator:move-parent-folder-and-navigate");
        await selectSuggestedFolder("Folder C");

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Folder B/Note B.md";
        });

        const movedExists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Folder C/Folder A/Note A.md");
        });
        expect(movedExists).toBe(true);

        const originalExists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Folder A/Note A.md");
        });
        expect(originalExists).toBe(false);
    });

    it("renames the parent folder of the current note", async function () {
        await obsidianPage.openFile("Folder A/Note A.md");

        await browser.executeObsidianCommand("note-navigator:rename-parent-folder");

        const textarea = browser.$(".modal.mod-file-rename .rename-textarea");
        await textarea.waitForExist();
        await browser.pause(250);
        await textarea.click();
        await textarea.setValue("Folder Renamed");
        await browser.keys("Enter");

        await browser.waitUntil(async function () {
            const exists = await browser.executeObsidian(({ app }) => {
                return !!app.vault.getAbstractFileByPath("Folder Renamed/Note A.md");
            });
            return exists === true;
        });

        const originalExists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Folder A/Note A.md");
        });
        expect(originalExists).toBe(false);
    });

    it("navigates through notes in alphabetical sort order and wraps around", async function () {
        await obsidianPage.openFile("Folder A/Note A.md");

        await browser.executeObsidianCommand("note-navigator:navigate-next-file");
        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Folder B/Note B.md";
        });

        await browser.executeObsidianCommand("note-navigator:navigate-next-file");
        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Folder C/Note C.md";
        });

        await browser.executeObsidianCommand("note-navigator:navigate-next-file");
        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note Root.md";
        });
    });
});
