import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator scroll past end", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/simple" });
    });

    it("scrolls past the end of the active note", async function () {
        await obsidianPage.openFile("Note 1.md");

        await browser.waitUntil(async function () {
            const activeFile = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return activeFile === "Note 1.md";
        });

        await browser.executeObsidianCommand("note-navigator:navigate-scroll-to-end-and-beyond");

        const scrollInfo = await browser.executeObsidian(({ app }) => {
            const leaves = app.workspace.getLeavesOfType("markdown");
            const view = leaves[0]?.view;
            const editor = view?.editor;
            const scrollDOM = editor?.cm?.scrollDOM;
            if (!scrollDOM) {
                return null;
            }
            return {
                paddingBottom: scrollDOM.style.paddingBottom,
                atEnd: scrollDOM.scrollTop === scrollDOM.scrollHeight,
            };
        });

        expect(scrollInfo).not.toBeNull();
        expect(scrollInfo.paddingBottom).toMatch(/\d+px/);
    });
});
