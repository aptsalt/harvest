import { chromium, type BrowserContext, type Page } from "playwright";
import type { Provider, ProviderName, TaskCategory, TaskComplexity } from "../types.js";

// Base class for browser-automated free-tier providers
export function createBrowserProvider(config: {
  name: ProviderName;
  url: string;
  strengths: TaskCategory[];
  maxComplexity: TaskComplexity;
  estimatedCostPerQuery: number;
  inputSelector: string;
  submitSelector: string;
  responseSelector: string;
  waitForResponse: string;
  /** Name of the cookie the site only sets for a signed-in account. */
  sessionCookie: RegExp;
  launch?: (userDataDir: string) => Promise<BrowserContext>;
}): Provider {
  let context: BrowserContext | null = null;
  let page: Page | null = null;

  const launch =
    config.launch ??
    ((userDataDir: string) =>
      chromium.launchPersistentContext(userDataDir, {
        headless: true,
        viewport: { width: 1280, height: 720 },
      }));

  const hasSession = async (): Promise<boolean> => {
    const cookies = await context!.cookies(config.url);
    return cookies.some((cookie) => config.sessionCookie.test(cookie.name));
  };

  const close = async (): Promise<void> => {
    const open = context;
    context = null;
    page = null;
    await open?.close().catch(() => undefined);
  };

  return {
    name: config.name,
    tier: "free",
    strengths: config.strengths,
    maxComplexity: config.maxComplexity,
    estimatedCostPerQuery: config.estimatedCostPerQuery,

    async isAvailable(): Promise<boolean> {
      try {
        // Check if we have a saved browser session
        const userDataDir = `${process.env.HOME || process.env.USERPROFILE}/.harvest/sessions/${config.name}`;
        context = await launch(userDataDir);
        page = context.pages()[0] ?? (await context.newPage());

        if (await hasSession()) {
          await page.goto(config.url, { waitUntil: "domcontentloaded", timeout: 10000 });
          // The site drops the cookie when it no longer accepts the session
          if (await hasSession()) return true;
        }
      } catch {
        // Treated as unavailable
      }
      await close();
      return false;
    },

    close,

    async generate(prompt: string): Promise<string> {
      if (!page) throw new Error(`${config.name}: no browser session`);

      await page.goto(config.url, { waitUntil: "domcontentloaded" });

      // Type prompt
      await page.locator(config.inputSelector).fill(prompt);
      await page.locator(config.submitSelector).click();

      // Wait for response
      await page.waitForSelector(config.waitForResponse, { timeout: 120000 });
      await page.waitForTimeout(2000); // wait for streaming to finish

      // Extract response
      const response = await page.locator(config.responseSelector).last().textContent();
      return response || "";
    },
  };
}
