import { expect, test as base } from '@playwright/test';

export { expect };

interface SecurityPolicyViolation {
  directive: string;
  blockedUri: string;
  sample: string;
}

declare global {
  interface Window {
    securityPolicyViolations: SecurityPolicyViolation[];
  }
}

/**
 * Playwright's `test`, plus a guard that fails the test if the page breaks its Content
 * Security Policy or Trusted Types (see src/index.html) at any point. Every spec imports
 * `test` and `expect` from here, so each flow the suite drives also checks the policy.
 */
export const test = base.extend<{ securityPolicyGuard: void }>({
  securityPolicyGuard: [
    async ({ page }, use) => {
      // Installed before any page script runs, so violations during startup count too.
      await page.addInitScript(() => {
        window.securityPolicyViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          window.securityPolicyViolations.push({
            directive: event.effectiveDirective,
            blockedUri: event.blockedURI,
            sample: event.sample,
          });
        });
      });

      await use();

      if (page.isClosed() || page.url() === 'about:blank') {
        return;
      }
      const violations = await page.evaluate(() => window.securityPolicyViolations);
      expect(violations, 'Content Security Policy or Trusted Types violations').toEqual([]);
    },
    { auto: true },
  ],
});
