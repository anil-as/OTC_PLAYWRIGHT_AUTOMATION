// File role: Verifies simulated OTC workflow behavior in healer_demo.spec.ts.

import { test, expect } from '@playwright/test';

// Local maintenance exercise: a DOM id changed but the business control did not.
test('healer demo preserves one submission and its acknowledged destination', async ({ page }) => {
  await page.setContent(`
    <button id="save-v2">Submit</button><output aria-label="Submission count">0</output>
    <script>
      document.querySelector('button').onclick = () => {
        const output = document.querySelector('output');
        output.textContent = String(Number(output.textContent) + 1);
        document.querySelector('button').remove();
        document.body.insertAdjacentHTML('beforeend', '<h1>Saved destination</h1>');
      };
    </script>
  `);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Saved destination', exact: true })).toBeVisible();
  await expect(page.getByLabel('Submission count', { exact: true })).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0);
});
