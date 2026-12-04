import { browser, expect } from "@wdio/globals";

describe("DIAG settings5", function () {
    beforeEach(async function () {
        await browser.reloadObsidian({ vault: "./test/vaults/folders" });
    });

    it("locate settings dom", async () => {
        const info = await browser.executeObsidian(({ app }) => {
            app.setting.open();
            const el = app.setting.contentEl;
            return {
                inBody: document.body.contains(el),
				isPopout: !!(app.setting as unknown as { popout?: unknown }).popout,
                winIsMain: (app.setting as unknown as { win?: unknown }).win === window,
                navCount: el.querySelectorAll(".vertical-tab-nav-item").length,
            };
        });
        // eslint-disable-next-line no-console
        console.log("DIAGLOC:", JSON.stringify(info));
        const docCount = await browser.executeObsidian(function () {
            return document.querySelectorAll(".vertical-tab-nav-item").length;
        });
        // eslint-disable-next-line no-console
        console.log("DOCCOUNT:", docCount);
        expect(true).toBe(true);
    });
});