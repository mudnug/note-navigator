import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator delete and navigate", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/simple" });
    });

    async function confirmDeletionDialog(): Promise<void> {
        const dialog = browser.$(".note-navigator-confirmation");
        await dialog.waitForExist({ timeout: 10000 });
        await dialog.$("button.mod-warning").click();
    }

    it("deletes the current file and navigates to the next note with confirmation enabled", async function () {
        await obsidianPage.openFile("Note 1.md");

        await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.showConfirmationPrompt = true;
        });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");
        await confirmDeletionDialog();

        await browser.waitUntil(async function () {
            const exists = await browser.executeObsidian(({ app }) => {
                return !!app.vault.getAbstractFileByPath("Note 1.md");
            });
            return exists === false;
        });

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 2.md";
        });
    });

    it("deletes the current file without navigating when navigateOnDelete is disabled", async function () {
        await obsidianPage.openFile("Note 1.md");

        await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.navigateOnDelete = false;
            plugin.settings.showConfirmationPrompt = false;
        });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");

        await browser.waitUntil(async function () {
            const exists = await browser.executeObsidian(({ app }) => {
                return !!app.vault.getAbstractFileByPath("Note 1.md");
            });
            return exists === false;
        });
    });

    it("deletes directly without a confirmation prompt when showConfirmationPrompt is disabled", async function () {
        await obsidianPage.openFile("Note 1.md");

        await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.showConfirmationPrompt = false;
        });

        await browser.executeObsidianCommand("note-navigator:delete-and-navigate");

        await browser.waitUntil(async function () {
            const exists = await browser.executeObsidian(({ app }) => {
                return !!app.vault.getAbstractFileByPath("Note 1.md");
            });
            return exists === false;
        });

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 2.md";
        });

        const modal = browser.$(".modal-container .modal");
        await expect(modal).not.toExist();
    });
});
