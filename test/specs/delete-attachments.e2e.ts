import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator delete with orphan attachments and empty folders", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/attachments" });
    });

    async function configureDeletion(options: {
        navigateOnDelete?: boolean;
        removeEmptyFolders?: boolean;
        removeOrphanAttachments?: boolean;
            showConfirmationPrompt?: boolean;
        showDeleteNotice?: boolean;
    }): Promise<void> {
        await browser.executeObsidian(({ app }, opts) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.removeOrphanAttachments = opts.removeOrphanAttachments ?? true;
            plugin.settings.removeEmptyFolders = opts.removeEmptyFolders ?? true;
            plugin.settings.showConfirmationPrompt = opts.showConfirmationPrompt ?? true;
            plugin.settings.showDeleteNotice = opts.showDeleteNotice ?? true;
            plugin.settings.navigateOnDelete = opts.navigateOnDelete ?? false;
            plugin.settings.maxDirectoryDeleteTraversal = 3;
            plugin.settings.statisticsStorageMode = 'pluginStorage';
            plugin.statisticsStorage.reset();
        }, options);
    }

    async function confirmDeletionDialog(): Promise<void> {
        const dialog = browser.$(".note-navigator-confirmation");
        await dialog.waitForExist({ timeout: 10000 });
        await dialog.$("button.mod-warning").click();
    }

    async function pathExists(path: string): Promise<boolean> {
        return await browser.executeObsidian(({ app }, target) => {
            return !!app.vault.getAbstractFileByPath(target);
        }, path);
    }

    it("lists orphan attachments and empty folders in the confirmation dialog and deletes them together", async function () {
        await obsidianPage.openFile("Project/Note.md");
        await configureDeletion({ showConfirmationPrompt: true });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");

        const dialog = browser.$(".note-navigator-confirmation");
        await dialog.waitForExist({ timeout: 10000 });
        const dialogText = await dialog.getText();
        expect(dialogText).toContain("pic.png");
        expect(dialogText).toContain("Project/_attachments");
        expect(dialogText).toContain("Project");

        await dialog.$("button.mod-warning").click();

        await browser.waitUntil(async function () {
            return (await pathExists("Project/Note.md")) === false
                && (await pathExists("Project/_attachments/pic.png")) === false
                && (await pathExists("Project/_attachments")) === false
                && (await pathExists("Project")) === false;
        });
        expect(await pathExists("Project/_attachments/pic.png")).toBe(false);
        expect(await pathExists("Project/_attachments")).toBe(false);
        expect(await pathExists("Project")).toBe(false);
        // The unrelated note must remain untouched.
        expect(await pathExists("Other/Next.md")).toBe(true);
    });

    it("increments the deletion statistics counters", async function () {
        await obsidianPage.openFile("Project/Note.md");
        await configureDeletion({ showConfirmationPrompt: true });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");
        await confirmDeletionDialog();

        await browser.waitUntil(async function () {
            const deleted = await browser.executeObsidian(({ app }) => {
                const plugin = app.plugins.getPlugin("note-navigator");
                return plugin.statisticsStorage.get('numberOfDeletedFiles');
            });
            return deleted === 1;
        });

        const stats = await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            const all = plugin.statisticsStorage.getAll();
            return {
                files: all.numberOfDeletedFiles,
                attachments: all.numberOfDeletedAttachments,
                folders: all.numberOfDeletedFolders,
            };
        });
        expect(stats.files).toBe(1);
        expect(stats.attachments).toBe(1);
        expect(stats.folders).toBeGreaterThanOrEqual(2);
    });

    it("restores files and folders when Undo is clicked on the delete notice", async function () {
        await obsidianPage.openFile("Project/Note.md");
        await configureDeletion({ showConfirmationPrompt: true, showDeleteNotice: true });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");
        await confirmDeletionDialog();

        const undoButton = browser.$(".note-navigator-undo-button");
        await undoButton.waitForExist({ timeout: 10000 });
        await undoButton.click();

        await browser.waitUntil(async function () {
            return (await pathExists("Project/Note.md")) === true;
        });
        expect(await pathExists("Project/_attachments/pic.png")).toBe(true);
        expect(await pathExists("Project/_attachments")).toBe(true);
        expect(await pathExists("Project")).toBe(true);
    });

    it("reveals the close hint and cancels auto-dismiss when the delete notice is interacted with", async function () {
        await obsidianPage.openFile("Project/Note.md");
        await configureDeletion({ showConfirmationPrompt: true, showDeleteNotice: true });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");
        await confirmDeletionDialog();

        const notice = browser.$(".note-navigator-delete-notice");
        await notice.waitForExist({ timeout: 10000 });

        const closeHint = browser.$(".note-navigator-close-hint");
        await closeHint.waitForExist();
        const hiddenBefore = await closeHint.getAttribute("hidden");
        expect(hiddenBefore).not.toBeNull();

        // A trusted pointer interaction on the notice cancels auto-dismiss and reveals the hint.
        const list = browser.$(".note-navigator-delete-notice-list");
        await list.click();

        await browser.waitUntil(async function () {
            const hidden = await closeHint.getAttribute("hidden");
            return hidden === null;
        });
    });

    it("does not delete attachments or folders when the related settings are disabled", async function () {
        await obsidianPage.openFile("Project/Note.md");
        await configureDeletion({
            removeEmptyFolders: false,
            removeOrphanAttachments: false,
            showConfirmationPrompt: false,
        });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");

        await browser.waitUntil(async function () {
            return (await pathExists("Project/Note.md")) === false;
        });
        expect(await pathExists("Project/_attachments/pic.png")).toBe(true);
        expect(await pathExists("Project/_attachments")).toBe(true);
        expect(await pathExists("Project")).toBe(true);
    });
});