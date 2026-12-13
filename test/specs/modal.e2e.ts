import { browser, expect } from "@wdio/globals";

describe("Note Navigator categorized note modal", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/simple" });
        await browser.executeObsidian(async ({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.categorizedNoteDefaultFolder = "currentFolder";
            plugin.settings.categorizedNoteFallbackFolder = "currentFolder";
            plugin.settings.categorizedNoteLastSelectedFolder = null;
            await plugin.saveSettings();
        });
    });

    it("opens the categorized note modal via command", async function () {
        await browser.executeObsidianCommand("note-navigator:add-categorized-note");
        const modal = browser.$(".qcn-modal");
        await expect(modal).toExist();
        await expect(browser.$(".qcn-title-input")).toExist();
    });

    it("creates a categorized note from the modal", async function () {
        await browser.executeObsidianCommand("note-navigator:add-categorized-note");

        const titleInput = browser.$(".qcn-title-input");
        await titleInput.waitForExist();
        await titleInput.click();
        await titleInput.setValue("Categorized Test Note");

        await browser.$(".qcn-modal .qcn-buttons button.mod-cta").click();

        await browser.waitUntil(async function () {
            const exists = await browser.executeObsidian(({ app }) => {
                return !!app.vault.getAbstractFileByPath("Categorized Test Note.md");
            });
            return exists === true;
        });
    });

    it("cancelling the categorized note modal closes it without creating a note", async function () {
        await browser.executeObsidianCommand("note-navigator:add-categorized-note");
        await expect(browser.$(".qcn-modal")).toExist();

        await browser.$(".qcn-modal .qcn-buttons button:not(.mod-cta)").click();

        await browser.$(".qcn-modal").waitForExist({ reverse: true, timeout: 10000 });

        const exists = await browser.executeObsidian(({ app }) => {
            return !!app.vault.getAbstractFileByPath("Categorized Test Note.md");
        });
        expect(exists).toBe(false);
    });
});
