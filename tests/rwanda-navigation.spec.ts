import { selectCountry } from './helpers/country'
import { expect, test } from '@playwright/test'

test('Rwanda navigation matches the supplied menu and keeps the existing submenu behavior', async ({ page }, info) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Open practice workspace' }).click()
  if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Toggle navigation' }).click()
  const menu = page.locator('.sidebar nav')
  await expect(menu.locator('.nav-caption')).toHaveText(['Main', 'Accounts', 'Products', 'Settings'])
  const labels = [
    ['Dashboard', 'Crypto Investment'],
    ['Voucher', 'Deposit', 'PayForClient', 'Withdraw', 'Investments', 'Whatsapp', 'Benefits', 'Team', 'Accounts'],
    ['Learning & services', 'Creator earnings', 'Games & entertainment', 'Shop'],
    ['Profile', 'Contact US'],
  ]
  for (const [index, expected] of labels.entries()) await expect(menu.locator('.nav-group').nth(index).locator(':scope > a, :scope > .nav-submenu > .nav-submenu-toggle')).toHaveText(expected)
  await expect(menu.getByRole('link', { name: 'Robotic Plans', exact: true })).toHaveCount(0)
  await expect(menu.getByRole('link', { name: 'Crypto Investment', exact: true })).toHaveAttribute('href', '/dashboard/trading')
  await page.goto('/dashboard/trading')
  await expect(page.locator('.feature-intro h2')).toHaveText('Crypto Investment')
  await expect(page.getByText('Investments open automatically when an administrator approves a robot payment.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'View investment plans' })).toHaveAttribute('href', '/dashboard/investments')
  await page.goto('/dashboard')
  if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await expect(menu.getByRole('link', { name: 'Deposit', exact: true })).toHaveAttribute('href', '/dashboard/deposit')
  await expect(menu.getByRole('button', { name: 'Voucher', exact: true })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Investments', exact: true })).toHaveAttribute('href', '/dashboard/investments')
  const benefits = menu.getByRole('button', { name: 'Benefits', exact: true })
  await benefits.click()
  const benefitsPanel = page.locator(`[id="${await benefits.getAttribute('aria-controls')}"]`)
  await expect(benefitsPanel.getByRole('link', { name: 'Ranks', exact: true })).toBeVisible()
  await expect(benefitsPanel.getByRole('link', { name: 'Claim Bonus', exact: true })).toBeVisible()
  const learning = menu.getByRole('button', { name: 'Learning & services', exact: true })
  await learning.click()
  const learningPanel = page.locator(`[id="${await learning.getAttribute('aria-controls')}"]`)
  await expect(learningPanel.getByRole('link', { name: 'Teach Kinyarwanda', exact: true })).toBeVisible()
  await expect(learningPanel.getByRole('button', { name: 'Forex Lessons', exact: true })).toBeVisible()
  await expect(page.locator('.investment-overview')).toBeVisible()
  await expect(page.locator('.investment-overview-grid .investment-overview-card')).toHaveCount(2)
  const plansTile = page.locator('.plans-tile')
  await expect(plansTile).toContainText('Investment plans')
  await expect(plansTile).toContainText('15 plans')
  await expect(plansTile).toContainText('Earn 8% daily · 30 days')
  await expect(plansTile).toContainText('Explore plans')
  await expect(plansTile).toHaveAttribute('href', '/dashboard/investments')
  await menu.getByRole('button', { name: 'Team', exact: true }).click()
  const level = menu.getByRole('button', { name: 'Level 2', exact: true })
  await level.click()
  const panel = page.locator(`[id="${await level.getAttribute('aria-controls')}"]`)
  await expect(panel.getByRole('link')).toHaveText(['Active', 'Inactive'])
  await expect(level.locator('svg')).toHaveCount(0)
  await panel.getByRole('link', { name: 'Inactive', exact: true }).click()
  await expect(page).toHaveURL(/\/referrals\/level-2\/inactive$/)
  await expect(page.locator('.team-toolbar .selected')).toHaveText('Inactive')
  for (const [route, title] of [['whatsapp', 'Whatsapp'], ['aviator', 'Aviator'], ['spin', 'Spin & Win'], ['fixed-bets', 'Fixed Bets'], ['soccer', 'Soccer'], ['whatsapp-earn', 'Whatsapp Earn'], ['meta-ads', 'Meta ADS'], ['reels', 'Reels'], ['tiktok', 'Tiktok Earn'], ['youtube', 'Youtube Earn']]) {
    await page.goto(`/dashboard/${route}`)
    await expect(page.locator('.page-heading h1')).toHaveText(title)
    await expect(page.getByText('Unknown route', { exact: true })).toHaveCount(0)
  }
  await page.goto('/dashboard/reversals')
  if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await expect(menu.getByRole('button', { name: 'Accounts', exact: true })).toHaveAttribute('aria-expanded', 'true')
  await expect(menu.getByRole('link', { name: 'Reversals', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('investment cards stay in two columns on mobile and fit small phones', async ({ page }, info) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Open practice workspace' }).click()
  const grid = page.locator('.investment-overview-grid')
  await expect(grid.locator('.investment-overview-card')).toHaveCount(2)
  const columns = () => grid.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)
  const equalTiles = async () => {
    const [total, plans] = await Promise.all([page.locator('.total-tile').boundingBox(), page.locator('.plans-tile').boundingBox()])
    return Math.abs(total!.width - plans!.width) <= 1
  }
  await expect.poll(columns).toBe(2)
  await expect.poll(equalTiles).toBeTruthy()
  await page.setViewportSize({ width: info.project.name === 'mobile' ? 320 : 1024, height: 740 })
  await expect.poll(columns).toBe(2)
  await expect.poll(equalTiles).toBeTruthy()
  if (info.project.name === 'mobile') {
    const cardHeight = () => grid.locator('.investment-overview-card').evaluateAll(cards => Math.max(...cards.map(card => card.getBoundingClientRect().height)))
    const walletHeight = () => page.locator('.wallet-tile').evaluateAll(tiles => Math.max(...tiles.map(tile => tile.getBoundingClientRect().height)))
    await expect.poll(cardHeight).toBeLessThan(100)
    await expect.poll(walletHeight).toBeLessThan(130)
    await expect(grid.locator('.investment-card-note').first()).toBeVisible()
    await expect(grid.locator('.investment-card-foot').last()).toBeVisible()
    await expect(page.locator('.plans-tile-action')).toContainText('Explore plans')
    await expect(page.locator('.plans-tile-action svg')).toBeVisible()
    await expect.poll(() => page.locator('.plans-tile-action').evaluate(action => action.getBoundingClientRect().height)).toBeLessThan(20)
    await expect.poll(() => page.locator('.investment-overview-card,.wallet-tile').evaluateAll(cards => cards.every(card => card.scrollHeight <= card.getBoundingClientRect().height + 1))).toBeTruthy()
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
})

test('country selection switches Rwanda menu without replacing other country menus', async ({ page }, info) => {
  for (const country of ['Burundi', 'Rwanda']) {
    await page.goto('/register')
    await selectCountry(page, country)
    await page.getByRole('button', { name: 'Open practice workspace' }).click()
    await page.goto('/dashboard')
    if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Toggle navigation' }).click()
    const menu = page.locator('.sidebar nav')
    if (country === 'Burundi') {
      await expect(menu.getByRole('link', { name: 'Robotic Plans', exact: true })).toBeVisible()
      await expect(menu.getByRole('link', { name: 'Aviator', exact: true })).toHaveCount(0)
    } else {
      const entertainment = menu.getByRole('button', { name: 'Games & entertainment', exact: true })
      await expect(entertainment).toBeVisible()
      await entertainment.click()
      await expect(menu.getByRole('button', { name: 'Aviator', exact: true })).toBeVisible()
      await expect(menu.getByRole('link', { name: 'Robotic Plans', exact: true })).toHaveCount(0)
    }
    if (info.project.name === 'mobile') await page.getByRole('button', { name: 'Close menu' }).click()
  }
})
