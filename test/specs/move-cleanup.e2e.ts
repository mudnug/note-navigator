import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator empty parent cleanup after move", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/move-cleanup" });
    });

    async function configure(options: {
        protectedPaths?: string[];
        removeEmptyFolders?: boolean;
        showConfirmationPrompt?: boolean;
    }): Promise<void> {
        await browser.executeObsidian(({ app }, opts) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.removeEmptyFolders = opts.removeEmptyFolders ?? true;
            plugin.settings.showConfirmationPrompt = opts.showConfirmationPrompt ?? true;
            plugin.settings.protectedFolders = (opts.protectedPaths ?? []).map((path) => ({ path, recursive: true }));
        }, options);
    }

    async function selectSuggestedFolder(folderName: string): Promise<void> {
        const input = browser.$(".modal-container input");
        await input.waitForExist();
        await input.click();
        await input.addValue(folderName);
        await browser.keys("Enter");
    }

    async function pathExists(path: string): Promise<boolean> {
        return await browser.executeObsidian(({ app }, target) => {
            return !!app.vault.getAbstractFileByPath(target);
        }, path);
    }

    it("prompts to delete the empty source folder after moving a file out of it", async function () {
        await obsidianPage.openFile("Top/Source/Note.md");
        await configure({ showConfirmationPrompt: true });

        await browser.executeObsidianCommand("note-navigator:move-and-navigate");
        await selectSuggestedFolder("Dest");

        const dialog = browser.$(".note-navigator-confirmation");
        await dialog.waitForExist({ timeout: 10000 });
        // The header lives in the modal title element; the folder path is in the content element.
        const modalText = await browser.$(".modal-container .modal").getText();
        expect(modalText).toContain("is now empty after moving its contents");
        const dialogText = await dialog.getText();
        expect(dialogText).toContain("Top/Source");

        await dialog.$("button.mod-warning").click();

        await browser.waitUntil(async function () {
            return (await pathExists("Top/Source")) === false;
        });
        expect(await pathExists("Dest/Note.md")).toBe(true);
        // The parent "Top" still contains the (now moved) Source, so it is not empty and must remain.
        expect(await pathExists("Top")).toBe(true);
    });

    it("deletes the empty source folder without a prompt when showConfirmationPrompt is disabled", async function () {
        await obsidianPage.openFile("Top/Source/Note.md");
        await configure({ showConfirmationPrompt: false });

        await browser.executeObsidianCommand("note-navigator:move-and-navigate");
        await selectSuggestedFolder("Dest");

        await browser.waitUntil(async function () {
            return (await pathExists("Top/Source")) === false;
        });
        const modalCount = await browser.executeObsidian(function () {
            return document.querySelectorAll(".modal-container .modal").length;
        });
        expect(modalCount).toBe(0);
    });

    it("keeps the empty source folder when removeEmptyFolders is disabled", async function () {
        await obsidianPage.openFile("Top/Source/Note.md");
        await configure({ removeEmptyFolders: false, showConfirmationPrompt: true });

        await browser.executeObsidianCommand("note-navigator:move-and-navigate");
        await selectSuggestedFolder("Dest");

        await browser.waitUntil(async function () {
            return (await pathExists("Dest/Note.md")) === true;
        });
        // Give any (unexpected) cleanup a chance to run before asserting.
        await browser.pause(500);
        expect(await pathExists("Top/Source")).toBe(true);
    });

    it("skips empty-folder cleanup when the source folder is protected", async function () {
        await obsidianPage.openFile("Top/Source/Note.md");
        await configure({ protectedPaths: ["Top/Source"], showConfirmationPrompt: true });

        await browser.executeObsidianCommand("note-navigator:move-and-navigate");
        await selectSuggestedFolder("Dest");

        await browser.waitUntil(async function () {
            return (await pathExists("Dest/Note.md")) === true;
        });
        await browser.pause(500);
        expect(await pathExists("Top/Source")).toBe(true);
    });

    it("moves the parent folder without deleting the previous grandparent", async function () {
        await obsidianPage.openFile("Top/Source/Note.md");
        await configure({ showConfirmationPrompt: true });

        await browser.executeObsidianCommand("note-navigator:move-parent-folder-and-navigate");
        await selectSuggestedFolder("Dest");

        await browser.waitUntil(async function () {
            return (await pathExists("Dest/Source/Note.md")) === true;
        });
        // The cleanup check reads the moved folder's (new) parent, so the old grandparent is left in place.
        expect(await pathExists("Top")).toBe(true);
        expect(await pathExists("Top/Source")).toBe(false);
    });
});