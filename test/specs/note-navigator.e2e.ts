import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator E2E", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/simple" });
    });

    it("opens the Categorized note modal via command", async function () {
        await browser.executeObsidianCommand("note-navigator:add-categorized-note");
        const modal = browser.$(".modal-container .modal");
        await expect(modal).toExist();
    });

    it("navigates to the next note via command", async function () {
        await obsidianPage.openFile("Note 1.md");

        const initialFile = await browser.executeObsidian(({ app }) => {
            return app.workspace.getActiveFile()?.path;
        });
        expect(initialFile).toBe("Note 1.md");

        await browser.executeObsidianCommand("note-navigator:navigate-next-file");

        await browser.waitUntil(async () => {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 2.md";
        });
    });
});
