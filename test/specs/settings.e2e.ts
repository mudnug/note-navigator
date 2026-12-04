import { browser, expect } from "@wdio/globals";

describe("Note Navigator settings tab and statistics page", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/folders" });
        await browser.executeObsidian(async ({ app }) => {
            const plugin = app.plugins.getPlugin("note-navigator");
            plugin.settings.removeEmptyFolders = true;
            plugin.settings.protectedFolders = [];
            plugin.settings.statisticsStorageMode = "pluginStorage";
            plugin.settings.numberOfSettingViews = 0;
            plugin.settings.numberOfDeletedFiles = 0;
            plugin.settings.numberOfDeletedFolders = 0;
            plugin.settings.numberOfFilesNavigated = 0;
            await plugin.statisticsStorage.setMode("pluginStorage", false);
            await plugin.saveSettings();
        });
    });

    async function openSettings(): Promise<void> {
        await browser.executeObsidian(({ app }) => {
            app.setting.open();
            app.setting.openTabById("note-navigator");
        });
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.setting.contentEl.querySelectorAll(".vertical-tab-content-container .setting-item").length > 0;
            });
        });
    }

    async function itemCount(name: string): Promise<number> {
        return await browser.executeObsidian(({ app }, target) => {
            const items = Array.from(app.setting.contentEl.querySelectorAll(".vertical-tab-content-container .setting-item"));
            return items.filter((item) => {
                const el = item as HTMLElement;
                const style = window.getComputedStyle(el);
                if (style.display === "none" || style.visibility === "hidden" || el.offsetParent === null) {
                    return false;
                }
                return el.querySelector(".setting-item-name")?.textContent?.trim() === target;
            }).length;
        }, name);
    }

    async function clickToggle(name: string): Promise<void> {
        await browser.executeObsidian(({ app }, target) => {
            const items = Array.from(app.setting.contentEl.querySelectorAll(".vertical-tab-content-container .setting-item"));
            const item = items.find((entry) => entry.querySelector(".setting-item-name")?.textContent?.trim() === target);
            const input = item?.querySelector(".checkbox-container input") as HTMLInputElement | null;
            input?.click();
        }, name);
    }

    async function clickButton(name: string, label: string): Promise<boolean> {
        return await browser.executeObsidian(({ app }, selectors) => {
            const items = Array.from(app.setting.contentEl.querySelectorAll(".vertical-tab-content-container .setting-item"));
            let item = items.find((entry) => entry.querySelector(".setting-item-name")?.textContent?.trim() === selectors.name);
            if (!item) {
                item = items.find((entry) =>
                    Array.from(entry.querySelectorAll("button") ?? []).some((b) => b.textContent?.trim() === selectors.label),
                );
            }
            const buttons = Array.from(item?.querySelectorAll("button") ?? []);
            const button = buttons.find((entry) => entry.textContent?.trim() === selectors.label);
            if (button) {
                button.click();
                return true;
            }
            return false;
        }, { label, name });
    }

    async function clickPage(name: string): Promise<void> {
        await browser.executeObsidian(({ app }, target) => {
            const items = Array.from(app.setting.contentEl.querySelectorAll(".vertical-tab-content-container .setting-item"));
            const item = items.find((entry) => entry.querySelector(".setting-item-name")?.textContent?.trim() === target);
            (item as HTMLElement | undefined)?.click();
        }, name);
    }

    it("increments the SettingViews counter when the settings tab is opened", async function () {
        await openSettings();
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.plugins.getPlugin("note-navigator").settings.numberOfSettingViews >= 1;
            });
        });
    });

    it("shows and hides removeEmptyFolders dependent controls when toggled", async function () {
        await openSettings();
        await browser.waitUntil(async function () {
            return (await itemCount("Parent directory traversal depth")) === 1;
        });

        await clickToggle("Remove empty folders");
        await browser.waitUntil(async function () {
            return (await itemCount("Parent directory traversal depth")) === 0;
        });
        expect(await itemCount("Add folder")).toBe(0);

        await clickToggle("Remove empty folders");
        await browser.waitUntil(async function () {
            return (await itemCount("Parent directory traversal depth")) === 1;
        });
    });

    it("adds and removes protected folders through the folder picker suggester", async function () {
        await openSettings();

        const clicked = await clickButton("Add folder", "Add folder");
        await browser.waitUntil(async function () {
            return await browser.executeObsidian(() => {
                return !!(window as { promptInputEl?: HTMLInputElement }).promptInputEl;
            });
        }, { timeout: 10000 });
        await browser.executeObsidian(() => {
            const input = (window as { promptInputEl?: HTMLInputElement }).promptInputEl;
            if (input) {
                input.focus();
                input.value = "Folder A";
                input.dispatchEvent(new Event("input", { bubbles: true }));
                input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
            }
        });

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.plugins.getPlugin("note-navigator").settings.protectedFolders.some((entry) => entry.path === "Folder A");
            });
        });

        await browser.waitUntil(async function () {
            return (await itemCount("Folder A")) === 1;
        });
        await clickButton("Folder A", "Remove protection");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.plugins.getPlugin("note-navigator").settings.protectedFolders.length === 0;
            });
        });
    });

    it("switches statistics storage mode and resets counters on the statistics page", async function () {
        await browser.executeObsidian(({ app }) => {
            app.plugins.getPlugin("note-navigator").settings.numberOfDeletedFiles = 5;
        });
        await openSettings();

        await clickPage("Statistics");
        await browser.waitUntil(async function () {
            return (await itemCount("Storage mode")) === 1;
        });

        await browser.executeObsidian(({ app }) => {
            const items = Array.from(app.setting.contentEl.querySelectorAll(".vertical-tab-content-container .setting-item"));
            const item = items.find((entry) => entry.querySelector(".setting-item-name")?.textContent?.trim() === "Storage mode");
            const select = item?.querySelector("select") as HTMLSelectElement | null;
            if (select) {
                select.value = "browserStorage";
                select.dispatchEvent(new Event("change", { bubbles: true }));
            }
        });

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                return app.plugins.getPlugin("note-navigator").statisticsStorage.getMode() === "browserStorage";
            });
        });

        await clickButton("Reset statistics", "Reset");

        await browser.waitUntil(async function () {
            return await browser.executeObsidian(({ app }) => {
                const all = app.plugins.getPlugin("note-navigator").statisticsStorage.getAll();
                return Object.values(all).every((value) => value === 0);
            });
        });
    });
});