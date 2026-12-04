import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator protected folder icons and vault events", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/protected" });
    });

    async function setProtected(paths: string[], showIcons = true): Promise<void> {
        await browser.executeObsidian(({ app }, opts) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.protectedFolders = opts.paths.map((path) => ({ path, recursive: true }));
            plugin.settings.showProtectedFolderIcons = opts.showIcons;
            plugin.settings.removeEmptyFolders = true;
            plugin.applyProtectedFolderIcons();
        }, { paths, showIcons });
    }

    async function protectedPaths(): Promise<string[]> {
        return await browser.executeObsidian(({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            return plugin.settings.protectedFolders.map((entry) => entry.path);
        });
    }

    async function iconCount(path: string): Promise<number> {
        return await browser.executeObsidian(({ app }, target) => {
            const selector = `.nav-folder-title[data-path="${target}"] .nav-folder-title-content .note-navigator-protected-icon`;
            return document.querySelectorAll(selector).length;
        }, path);
    }

    async function clickModalButtonByText(text: string): Promise<void> {
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }, label) => {
                const buttons = Array.from(document.querySelectorAll(".modal-container .modal button"));
                const target = buttons.find((button) => button.textContent?.trim() === label);
                if (!target) return false;
                (target as HTMLButtonElement).click();
                return true;
            }, text);
        });
    }

    async function mockSelectedFolder(path: string): Promise<void> {
        // The bundled Obsidian FileExplorerView does not expose getSelectedItems, so the plugin's
        // getSelectedFolder() normally returns null. Mock it to exercise the selection code path.
        await browser.executeObsidian(({ app }, target) => {
            const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
            const view = leaf?.view as unknown as Record<string, unknown> | undefined;
            const folder = app.vault.getAbstractFileByPath(target);
            if (view && folder) {
                view.getSelectedItems = () => [folder];
            }
        }, path);
    }

    it("renders a protected icon next to protected folders in the file explorer", async function () {
        await setProtected(["Protected Folder"], true);

        await browser.waitUntil(async function () {
            return (await iconCount("Protected Folder")) > 0;
        });
    });

    it("adds and removes icons when showProtectedFolderIcons is toggled", async function () {
        await setProtected(["Protected Folder"], true);
        await browser.waitUntil(async function () {
            return (await iconCount("Protected Folder")) > 0;
        });

        await setProtected(["Protected Folder"], false);
        expect(await iconCount("Protected Folder")).toBe(0);

        await setProtected(["Protected Folder"], true);
        await browser.waitUntil(async function () {
            return (await iconCount("Protected Folder")) > 0;
        });
    });

    it("keeps protection when 'Keep protected' is chosen after renaming a protected folder", async function () {
        await setProtected(["Protected Folder", "Protected Folder/Sub"], true);
        await obsidianPage.openFile("Protected Folder/Protected Note.md");

        await browser.executeObsidianCommand("note-navigator:rename-parent-folder");
        const textarea = browser.$(".modal.mod-file-rename .rename-textarea");
        await textarea.waitForExist();
        await browser.pause(250);
        await textarea.click();
        await textarea.setValue("Renamed Folder");
        await browser.keys("Enter");

        await clickModalButtonByText("Keep protected");

        await browser.waitUntil(async function () {
            return (await protectedPaths()).includes("Renamed Folder");
        });
        const paths = await protectedPaths();
        expect(paths).toContain("Renamed Folder");
        expect(paths).toContain("Renamed Folder/Sub");
        expect(paths).not.toContain("Protected Folder");
    });

    it("removes protection when 'Remove protection' is chosen after renaming a protected folder", async function () {
        await setProtected(["Protected Folder"], true);
        await obsidianPage.openFile("Protected Folder/Protected Note.md");

        await browser.executeObsidianCommand("note-navigator:rename-parent-folder");
        const textarea = browser.$(".modal.mod-file-rename .rename-textarea");
        await textarea.waitForExist();
        await browser.pause(250);
        await textarea.click();
        await textarea.setValue("Renamed Folder");
        await browser.keys("Enter");

        await clickModalButtonByText("Remove protection");

        await browser.waitUntil(async function () {
            return (await protectedPaths()).length === 0;
        });
    });

    it("drops a protected folder from settings when it is deleted", async function () {
        await setProtected(["Protected Folder"], true);

        await browser.executeObsidian(async ({ app, obsidian }) => {
            const folder = app.vault.getAbstractFileByPath("Protected Folder");
            if (folder instanceof obsidian.TFolder) {
                await app.fileManager.trashFile(folder);
            }
        });

        await browser.waitUntil(async function () {
            return !(await protectedPaths()).includes("Protected Folder");
        });
    });

    it("protects a file-explorer-selected folder via the command", async function () {
        await setProtected([], true);
        await obsidianPage.openFile("Outside Note.md");

        await mockSelectedFolder("Protected Folder");
        await browser.executeObsidianCommand("note-navigator:add-folder-to-protected");

        await browser.waitUntil(async function () {
            return (await protectedPaths()).includes("Protected Folder");
        });
        // The selected folder is protected instead of the active file's parent (vault root).
        expect(await protectedPaths()).not.toContain("");
    });

    it("reports when the selected folder is already protected", async function () {
        await setProtected(["Protected Folder"], true);
        await obsidianPage.openFile("Outside Note.md");

        await mockSelectedFolder("Protected Folder");
        await browser.executeObsidianCommand("note-navigator:add-folder-to-protected");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(function () {
                return (document.body.textContent ?? "").includes("already protected");
            });
        });
    });
});