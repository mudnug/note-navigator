import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator attachment folder fading", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/attachment-fade" });
    });

    async function applyFade(options: { attachmentFolderPath: string; fadeAttachmentFolders: boolean }): Promise<void> {
        await browser.executeObsidian(({ app }, opts) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.fadeAttachmentFolders = opts.fadeAttachmentFolders;
            app.vault.setConfig("attachmentFolderPath", opts.attachmentFolderPath);
            app.workspace.trigger("config-change");
            plugin.applyAttachmentFade();
        }, options);
    }

    async function isFaded(path: string): Promise<boolean> {
        return await browser.executeObsidian(({ app }, target) => {
            const title = document.querySelector(`.nav-folder-title[data-path="${target}"]`);
            const folder = title?.closest(".nav-folder");
            return folder?.classList.contains("note-navigator-fade") ?? false;
        }, path);
    }

    it("applies the fade class to the configured attachment folder", async function () {
        await obsidianPage.openFile("Note.md");
        await applyFade({ attachmentFolderPath: "_attachments", fadeAttachmentFolders: true });

        await browser.waitUntil(async function () {
            return await isFaded("_attachments");
        });
        expect(await isFaded("Keep")).toBe(false);
    });

    it("moves the fade when attachmentFolderPath changes via config-change", async function () {
        await obsidianPage.openFile("Note.md");
        await applyFade({ attachmentFolderPath: "_attachments", fadeAttachmentFolders: true });
        await browser.waitUntil(async function () {
            return await isFaded("_attachments");
        });

        await applyFade({ attachmentFolderPath: "Keep", fadeAttachmentFolders: true });

        await browser.waitUntil(async function () {
            return await isFaded("Keep");
        });
        expect(await isFaded("_attachments")).toBe(false);
    });

    it("does not fade any folder when fadeAttachmentFolders is disabled", async function () {
        await obsidianPage.openFile("Note.md");
        await applyFade({ attachmentFolderPath: "_attachments", fadeAttachmentFolders: false });

        await browser.pause(300);
        expect(await isFaded("_attachments")).toBe(false);
        expect(await isFaded("Keep")).toBe(false);
    });
});