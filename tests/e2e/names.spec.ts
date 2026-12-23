import { test } from '@playwright/test';
import { mockStatus } from './term';
import { expectBarNames, expectContactNames, expectSearchName } from './names';

const SIZES = { wide: { width: 1440, height: 900 }, narrow: { width: 390, height: 844 } };

for (const javaScriptEnabled of [true, false]) {
  test.describe(javaScriptEnabled ? 'with javascript' : 'without javascript', () => {
    test.use({ javaScriptEnabled });
    test.beforeEach(async ({ page }) => mockStatus(page));

    for (const [path, lang] of [['/', 'de'], ['/en', 'en']] as const) {
      for (const width of ['wide', 'narrow'] as const) {
        test(`${path} names its places, the search and the contacts on a ${width} screen`, async ({ page }) => {
          await page.setViewportSize(SIZES[width]);
          await page.goto(path);
          await expectBarNames(page, lang, width);
          if (javaScriptEnabled) await expectSearchName(page, lang, width);
          await expectContactNames(page);
        });
      }
    }
  });
}
