import { browser, expect } from "@wdio/globals";

describe("Note Navigator new project creation in categorized note modal", function () {
    async function closeAnyModal(): Promise<void> {
        await browser.executeObsidian(() => {
            const buttons = Array.from(document.querySelectorAll(".qcn-buttons button"));
            const cancel = buttons.find((button) => button.textContent?.trim() === "Cancel");
            (cancel as HTMLButtonElement | undefined)?.click();
        });
        await browser.pause(100);
        await browser.executeObsidian(() => {
            const buttons = Array.from(document.querySelectorAll(".unsaved-changes-buttons button"));
            const discard = buttons.find((button) => button.textContent?.trim() === "Discard & close");
            (discard as HTMLButtonElement | undefined)?.click();
        });
        await browser.pause(100);
    }

    beforeEach(async function () {
        await closeAnyModal();
        await browser.reloadObsidian({ vault: "./test/vaults/categorized" });
        await browser.executeObsidian(async ({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.projectsFolder = "01 🚀 Project";
            plugin.settings.inboxFolder = "00 📥 Inbox/Quicknote";
            plugin.settings.categorizedNoteProjectSelector = "dropdown";
            plugin.settings.showConfirmationPrompt = true;
            await plugin.saveSettings();
        });
    });

    afterEach(async function () {
        await closeAnyModal();
    });

    async function openModal(): Promise<void> {
        await browser.executeObsidianCommand("note-navigator:add-categorized-note");
        await browser.$(".qcn-modal").waitForExist({ timeout: 10000 });
        await browser.$(".qcn-body-editor .cm-content").waitForExist({ timeout: 10000 });
    }

    async function typeBody(text: string): Promise<void> {
        const content = browser.$(".qcn-body-editor .cm-content");
        await content.click();
        await browser.keys(text);
    }

    async function clickButton(containerSelector: string, text: string): Promise<void> {
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }, selectors) => {
                const buttons = Array.from(document.querySelectorAll(selectors.container + " button"));
                const target = buttons.find((button) => button.textContent?.trim() === selectors.text);
                if (!target) return false;
                (target as HTMLButtonElement).click();
                return true;
            }, { container: containerSelector, text });
        });
    }

    async function pressModalKey(options: { key: string; ctrlKey?: boolean; shiftKey?: boolean }): Promise<void> {
        await browser.executeObsidian(({ app }, opts) => {
            const modal = document.querySelector(".qcn-modal") ?? document.body;
            modal.dispatchEvent(new KeyboardEvent("keydown", {
                bubbles: true,
                cancelable: true,
                code: opts.key,
                ctrlKey: opts.ctrlKey ?? false,
                key: opts.key,
                shiftKey: opts.shiftKey ?? false,
            }));
        }, options);
    }

    async function projectExists(name: string): Promise<boolean> {
        return await browser.executeObsidian(({ app }, projectName) => {
            return !!app.vault.getFolderByPath(`01 🚀 Project/${projectName}`);
        }, name);
    }

    async function modalExists(): Promise<boolean> {
        return await browser.$(".qcn-modal").isExisting();
    }

    async function unsavedPromptExists(): Promise<boolean> {
        return await browser.$(".unsaved-changes-buttons").isExisting();
    }

    async function enterNewProjectMode(name: string): Promise<void> {
        await clickButton(".qcn-project-field-header-row", "New project");
        const input = browser.$(".qcn-new-project-input");
        await input.waitForExist({ timeout: 5000 });
        await input.setValue(name);
    }

    it("creates project and closes modal on Create button click without unsaved prompt", async function () {
        await openModal();
        await typeBody("Body content that would trigger unsaved guard");
        await browser.$(".qcn-title-input").setValue("Test Note");

        await enterNewProjectMode("New Project Via Click");
        await clickButton(".qcn-buttons", "Create");

        await browser.waitUntil(async () => !(await modalExists()), { timeout: 10000, interval: 200 });
        expect(await unsavedPromptExists()).toBe(false);
        expect(await projectExists("New Project Via Click")).toBe(true);
    });

    it("creates project and closes modal on Mod+Enter without unsaved prompt", async function () {
        await openModal();
        await typeBody("Body content that would trigger unsaved guard");
        await browser.$(".qcn-title-input").setValue("Test Note ModEnter");

        await enterNewProjectMode("New Project Via ModEnter");
        await pressModalKey({ ctrlKey: true, key: "Enter" });

        await browser.waitUntil(async () => !(await modalExists()), { timeout: 10000, interval: 200 });
        expect(await unsavedPromptExists()).toBe(false);
        expect(await projectExists("New Project Via ModEnter")).toBe(true);
    });

    it("creates project and closes modal on Mod+Shift+Enter without unsaved prompt", async function () {
        await openModal();
        await typeBody("Body content that would trigger unsaved guard");
        await browser.$(".qcn-title-input").setValue("Test Note ModShiftEnter");

        await enterNewProjectMode("New Project Via ModShiftEnter");
        await pressModalKey({ ctrlKey: true, key: "Enter", shiftKey: true });

        await browser.waitUntil(async () => !(await modalExists()), { timeout: 10000, interval: 200 });
        expect(await unsavedPromptExists()).toBe(false);
        expect(await projectExists("New Project Via ModShiftEnter")).toBe(true);
    });

    it("keeps modal open and stays in new project mode for invalid folder name", async function () {
        await openModal();
        await typeBody("Some body content");
        await browser.$(".qcn-title-input").setValue("Test Note");

        await enterNewProjectMode("Invalid/Name");
        await clickButton(".qcn-buttons", "Create");

        await browser.pause(500);
        expect(await modalExists()).toBe(true);
        expect(await browser.$(".qcn-new-project-input").getValue()).toBe("Invalid/Name");
    });

    it("keeps modal open and stays in new project mode for duplicate folder name", async function () {
        await openModal();
        await typeBody("Some body content");
        await browser.$(".qcn-title-input").setValue("Test Note");

        await enterNewProjectMode("Alpha");
        await clickButton(".qcn-buttons", "Create");

        await browser.pause(500);
        expect(await modalExists()).toBe(true);
        expect(await browser.$(".qcn-new-project-input").getValue()).toBe("Alpha");
    });
});