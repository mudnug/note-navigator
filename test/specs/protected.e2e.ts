import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator protected folders", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/protected" });
    });

    it("adds the current file's parent folder to protected folders", async function () {
        await obsidianPage.openFile("Protected Folder/Protected Note.md");

        await browser.executeObsidianCommand("note-navigator:add-folder-to-protected");

        await browser.waitUntil(async function () {
            const protectedFolders = await browser.executeObsidian(({ app }) => {
                const plugin = app.plugins.getPlugin("note-navigator");
                return plugin.settings.protectedFolders.map((entry) => entry.path);
            });
            return protectedFolders.includes("Protected Folder");
        });
    });

    it("refuses to move a protected parent folder", async function () {
        await obsidianPage.openFile("Protected Folder/Protected Note.md");

        await browser.executeObsidianCommand("note-navigator:add-folder-to-protected");

        await browser.waitUntil(async function () {
            const protectedFolders = await browser.executeObsidian(({ app }) => {
                const plugin = app.plugins.getPlugin("note-navigator");
                return plugin.settings.protectedFolders.map((entry) => entry.path);
            });
            return protectedFolders.includes("Protected Folder");
        });

        await browser.executeObsidianCommand("note-navigator:move-parent-folder-and-navigate");

        const noticeText = await browser.executeObsidian(function () {
            return document.body.textContent ?? "";
        });
        expect(noticeText).toContain("cannot be moved");
    });
});
