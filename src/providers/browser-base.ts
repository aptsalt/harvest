import { chromium, type Browser, type Page } from "playwright";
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
  loginCheck?: string;
}): Provider {
  let browser: Browser | null = null;
  let page: Page | null = null;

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
        browser = await chromium.launchPersistentContext(userDataDir, {
          headless: true,
          viewport: { width: 1280, height: 720 },
        }).then((ctx) => {
          page = ctx.pages()[0] || null;
          return ctx.browser();
        }).catch(() => null);

        if (!browser || !page) return false;

        await page.goto(config.url, { waitUntil: "domcontentloaded", timeout: 10000 });

        // Check if logged in
        if (config.loginCheck) {
          const loggedIn = await page.locator(config.loginCheck).isVisible().catch(() => false);
          return loggedIn;
        }
        return true;
      } catch {
        return false;
      }
    },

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
