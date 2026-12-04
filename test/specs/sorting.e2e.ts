import { browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

describe("Note Navigator sorting edge cases", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/sorting" });
    });

    async function navigateNextAndGetPath(): Promise<string | undefined> {
        const previousPath = await browser.executeObsidian(({ app }) => {
            return app.workspace.getActiveFile()?.path;
        });

        await browser.executeObsidianCommand("note-navigator:navigate-next-file");

        await browser.waitUntil(async function () {
            const currentPath = await browser.executeObsidian(({ app }) => {
                return app.workspace.getActiveFile()?.path;
            });
            return currentPath !== undefined && currentPath !== previousPath;
        });

        return await browser.executeObsidian(({ app }) => {
            return app.workspace.getActiveFile()?.path;
        });
    }

    it("navigates across natural numbers, case, symbols, non-md files, and empty folders", async function () {
        // Create an empty nested folder chain at runtime (git does not track empty dirs)
        await browser.executeObsidian(async ({ app }) => {
            if (!app.vault.getAbstractFileByPath("Empty")) {
                await app.vault.createFolder("Empty");
            }
            if (!app.vault.getAbstractFileByPath("Empty/Nested Empty")) {
                await app.vault.createFolder("Empty/Nested Empty");
            }
        });

        // Verify natural numeric ordering & suffix ordering:
        // Note.md -> Note 1.md -> Note 1 1.md -> Note 2.md -> Note 10.md -> Notesdf.md
        await obsidianPage.openFile("Note.md");
        const noteSequence: (string | undefined)[] = [];
        for (let i = 0; i < 5; i++) {
            noteSequence.push(await navigateNextAndGetPath());
        }
        expect(noteSequence).toEqual([
            "Note 1.md",
            "Note 1 1.md",
            "Note 2.md",
            "Note 10.md",
            "Notesdf.md",
        ]);

        // Verify case-insensitive ordering (sensitivity: "base"):
        // I am upper.md -> if lower.md -> Junior.md
        await obsidianPage.openFile("I am upper.md");
        expect(await navigateNextAndGetPath()).toBe("if lower.md");
        expect(await navigateNextAndGetPath()).toBe("Junior.md");

        // Verify numeric & date-prefixed filenames (071422 is numerically 71422):
        await obsidianPage.openFile("2.507 note.md");
        const numericSequence: (string | undefined)[] = [];
        for (let i = 0; i < 6; i++) {
            numericSequence.push(await navigateNextAndGetPath());
        }
        expect(numericSequence).toEqual([
            "400 note.md",
            "1999 note.md",
            "2025.md",
            "2025- numbers.md",
            "2025-10-21 note.md",
            "071422 note.md",
        ]);

        // Verify repeated-symbol tie-breaking & mid-filename symbols vs numbers:
        await obsidianPage.openFile("---------------------.md");
        expect(await navigateNextAndGetPath()).toBe("----------------------.md");

        await obsidianPage.openFile("W --- 7pm.md");
        expect(await navigateNextAndGetPath()).toBe("W @@@ 7pm.md");
        expect(await navigateNextAndGetPath()).toBe("W 098 @ 7pm.md");

        // Verify skipping non-md files (_attachments/doc.pdf, image.png, Beta/_attachments/Acer.png),
        // skipping empty folders (Empty/Nested Empty), traversing subfolders in order, and wrapping around:
        await obsidianPage.openFile("W 098 @ 7pm.md");
        const folderSequence: (string | undefined)[] = [];
        for (let i = 0; i < 6; i++) {
            folderSequence.push(await navigateNextAndGetPath());
        }
        expect(folderSequence).toEqual([
            "Beta/Acer.md",
            "Beta/Untitled.md",
            "Untitled/A.md",
            "Untitled 1/B.md",
            "Untitled 2/C.md",
            "---------------------.md",
        ]);
    });

    it("respects reverse alphabetical sort order for natural numbers", async function () {
        await browser.executeObsidian(async ({ app }) => {
            const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
            if (leaf?.view) {
                const state = leaf.view.getState();
                await leaf.view.setState({ ...state, sortOrder: "alphabeticalReverse" }, { history: false });
            }
        });

        await obsidianPage.openFile("Note 10.md");
        const reverseSequence: (string | undefined)[] = [];
        for (let i = 0; i < 4; i++) {
            reverseSequence.push(await navigateNextAndGetPath());
        }
        expect(reverseSequence).toEqual([
            "Note 2.md",
            "Note 1 1.md",
            "Note 1.md",
            "Note.md",
        ]);
    });
});
