import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator navigation", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/simple" });
    });

    it("navigates to the next note via command", async function () {
        await obsidianPage.openFile("Note 1.md");

        await browser.executeObsidianCommand("note-navigator:navigate-next-file");

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 2.md";
        });
    });

    it("navigates to the previous note via command", async function () {
        await obsidianPage.openFile("Note 2.md");

        await browser.executeObsidianCommand("note-navigator:navigate-previous-file");

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 1.md";
        });
    });

    it("navigating previous from the first note wraps to the last note", async function () {
        await obsidianPage.openFile("Note 1.md");

        await browser.executeObsidianCommand("note-navigator:navigate-previous-file");

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 2.md";
        });
    });

    it("navigate-next-file with no active file does nothing", async function () {
        await browser.executeObsidianCommand("note-navigator:navigate-next-file");

        const activeFile = await browser.executeObsidian(({ app }) => {
            return app.workspace.getActiveFile()?.path;
        });
        expect(activeFile).toBeNull();
    });
});
