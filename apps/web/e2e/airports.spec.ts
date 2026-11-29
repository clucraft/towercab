import { expect, test } from '@playwright/test';
import { KLAF_SUMMARY, mockBackend, summary } from './mocks';

/**
 * Finding an airport among many: the landing page and the switcher in the top bar, with a server that lists
 * KLAF in its config file and has the catalog add others.
 */

const AIRPORTS = [
  KLAF_SUMMARY,
  summary('KIND', 'Indianapolis International Airport', 'Indianapolis', 'IN', { size: 'large' }),
  summary('KORD', "Chicago O'Hare International Airport", 'Chicago', 'IL', { size: 'large' }),
  summary('KMDW', 'Chicago Midway International Airport', 'Chicago', 'IL', { size: 'large' }),
  summary('KSPI', 'Abraham Lincoln Capital Airport', 'Springfield', 'IL'),
  summary('KSGF', 'Springfield-Branson National Airport', 'Springfield', 'MO'),
  summary('KDEN', 'Denver International Airport', 'Denver', 'CO', { size: 'large' }),
  summary('KDTW', 'Detroit Metropolitan Wayne County Airport', 'Detroit', 'MI', { size: 'large' }),
  summary('KDAY', 'James M Cox Dayton International Airport', 'Dayton', 'OH'),
  summary('KFWA', 'Fort Wayne International Airport', 'Fort Wayne', 'IN'),
];

test('the landing page lists the configured airports and finds the others', async ({ page }) => {
  await mockBackend(page, { airports: AIRPORTS });
  await page.goto('/');
  const cards = page.locator('.airport-card');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('KLAF');
  await expect(cards.first()).toContainText('West Lafayette, IN');
  await expect(page.getByText('9 more airports: search by code, name or city.')).toBeVisible();

  const search = page.getByTestId('airport-search');
  await search.fill('chicago');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('KMDW');
  await expect(cards.nth(1)).toContainText('KORD');

  await search.fill('springfield il');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Abraham Lincoln Capital Airport');

  await search.fill('zzzz');
  await expect(cards).toHaveCount(0);
  await expect(page.getByText('No airport matches "zzzz".')).toBeVisible();

  // Enter opens the best match.
  await search.fill('ord');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/KORD(\?|$)/);
});

test('the switcher in the top bar searches every airport', async ({ page }) => {
  await mockBackend(page, { airports: AIRPORTS });
  await page.goto('/KLAF');
  await expect(page.getByTestId('airport-page')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });

  const switcher = page.getByTestId('airport-switcher');
  await expect(switcher).toHaveValue('KLAF · Purdue University Airport');

  // Opened with nothing typed, it offers the configured airports.
  await switcher.click();
  // The page has other lists (the runway ends, for one); these are the airports.
  const options = page.getByTestId('airport-options').getByRole('option');
  await expect(options).toHaveCount(1);
  await expect(switcher).toHaveValue('');

  // Escape leaves things as they were.
  await switcher.pressSequentially('den');
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText('Denver International Airport');
  await switcher.press('Escape');
  await expect(switcher).toHaveValue('KLAF · Purdue University Airport');
  await expect(page.getByTestId('airport-options')).toHaveCount(0);
  await expect(page).toHaveURL(/\/KLAF(\?|$)/);

  // The arrow keys move through the matches, Enter opens one.
  await switcher.click();
  await switcher.pressSequentially('chic');
  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  await switcher.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(options.nth(1)).toContainText('KORD');
  await switcher.press('Enter');
  await expect(page).toHaveURL(/\/KORD(\?|$)/);
});

test('an airport in the switcher can be picked with the mouse', async ({ page }) => {
  await mockBackend(page, { airports: AIRPORTS });
  await page.goto('/KLAF');
  await expect(page.getByTestId('airport-page')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  const switcher = page.getByTestId('airport-switcher');
  await switcher.click();
  await switcher.pressSequentially('fort wayne');
  await page.getByTestId('airport-options').getByRole('option', { name: /KFWA/ }).click();
  await expect(page).toHaveURL(/\/KFWA(\?|$)/);
});
