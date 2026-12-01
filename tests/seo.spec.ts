import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { faqQuestions } from '../frontend/src/lib/faq'

const site = 'https://www.lipahub1.com'
const distPath = path.resolve(process.cwd(), 'frontend/dist')

function decodeHtml(value: string) {
  return value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>')
}

function firstMatch(value: string, expression: RegExp) {
  return expression.exec(value)?.[1] ?? ''
}

async function rawHtml(route: string) {
  const fileName = route === '/' ? 'index.html' : `${route.slice(1)}.html`
  return readFile(path.join(distPath, fileName), 'utf8')
}

async function jsonLdBlocks(route: string) {
  const html = await rawHtml(route)
  return [...html.matchAll(/<script id="([^"]+)" type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => ({ id: match[1], data: JSON.parse(match[2]) }))
}

const publicPages = [
  ['/', 'LipaHub | Online Work, Digital Skills & Earn Online Worldwide'],
  ['/about', 'About LipaHub | Global Learning Hub Built in East Africa'],
  ['/global', 'LipaHub Global | Online Work & Digital Skills Worldwide'],
  ['/east-africa', 'LipaHub East Africa | Rwanda, Uganda, Kenya & Burundi'],
  ['/online-work', 'Online Work Worldwide | Akazikeza & Digital Skills | LipaHub'],
  ['/business', 'LipaHub Business | Global Learning & Community Partnerships'],
  ['/install', 'Install the LipaHub App | Learn and Connect on Mobile'],
  ['/terms', 'LipaHub Terms of Use'],
  ['/privacy', 'LipaHub Privacy Notice'],
] as const

test('public SEO pages expose unique metadata, canonicals and crawlable content', async ({ page }) => {
  for (const [path, title] of publicPages) {
    await page.goto(path)
    await expect(page).toHaveTitle(title)
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{40}/)
    expect((await page.locator('meta[name="description"]').getAttribute('content'))?.length ?? 0, `${path} description`).toBeLessThanOrEqual(160)
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index,follow/)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${site}${path}`)
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${site}${path}`)
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${site}/og-image.png`)
    await expect(page.locator('meta[property="og:type"]')).toHaveCount(1)
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows`).toBeTruthy()
  }
  await page.goto('/online-work')
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article')
  await expect(page.locator('script#lipahub-page-jsonld')).toHaveCount(1)
  expect(await page.locator('script#lipahub-page-jsonld').textContent()).toContain('"@type":"Article"')
})

test('FAQ structured data is homepage-only and matches the visible FAQ', async ({ page }) => {
  await page.goto('/')
  const faqScript = page.locator('script#lipahub-page-jsonld')
  await expect(faqScript).toHaveCount(1)
  const faq = JSON.parse((await faqScript.textContent()) || '{}')
  expect(faq['@type']).toBe('FAQPage')
  const schemaQuestions = faq.mainEntity.map((item: { name: string }) => item.name)
  const visibleQuestions = await page.locator('.faq-list article > button').evaluateAll(buttons => buttons.map(button => (button.textContent || '').replace(/[+−]\s*$/, '').trim()))
  expect(schemaQuestions).toEqual(visibleQuestions)

  await page.goto('/about')
  await expect(page.locator('script#lipahub-page-jsonld')).toHaveCount(1)
  const about = JSON.parse((await page.locator('script#lipahub-page-jsonld').textContent()) || '{}')
  expect(about['@type']).toBe('AboutPage')
  expect((await page.locator('script[type="application/ld+json"]').allTextContents()).join(' ')).not.toContain('"FAQPage"')
})

test('generated HTML exposes unique route-specific metadata before JavaScript', async () => {
  const titles: string[] = []
  const descriptions: string[] = []
  const canonicals: string[] = []
  for (const [pathName, title] of publicPages) {
    const html = await rawHtml(pathName)
    const description = decodeHtml(firstMatch(html, /<meta name="description" content="([^"]*)"/))
    const canonical = firstMatch(html, /<link rel="canonical" href="([^"]*)"/)
    expect(decodeHtml(firstMatch(html, /<title>([^<]*)<\/title>/))).toBe(title)
    expect(description.length).toBeGreaterThan(40)
    expect(description.length).toBeLessThanOrEqual(160)
    expect(canonical).toBe(`${site}${pathName}`)
    expect(decodeHtml(firstMatch(html, /<meta property="og:title" content="([^"]*)"/))).toBe(title)
    expect(decodeHtml(firstMatch(html, /<meta name="twitter:title" content="([^"]*)"/))).toBe(title)
    expect(html).toContain(`<meta property="og:url" content="${site}${pathName}" />`)
    expect(html).toContain(`<meta property="og:image" content="${site}/og-image.png" />`)
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(html).toContain('<div id="root"><')
    titles.push(title)
    descriptions.push(description)
    canonicals.push(canonical)
  }
  expect(new Set(titles).size).toBe(titles.length)
  expect(new Set(descriptions).size).toBe(descriptions.length)
  expect(new Set(canonicals).size).toBe(canonicals.length)
})

test('generated structured data is valid, scoped and aligned with the FAQ', async () => {
  const homeBlocks = await jsonLdBlocks('/')
  const homePage = homeBlocks.find(block => block.id === 'lipahub-page-jsonld')?.data
  expect(homePage?.['@type']).toBe('FAQPage')
  expect((homePage as { mainEntity: { name: string }[] }).mainEntity.map(item => item.name)).toEqual(faqQuestions.map(([question]) => question))
  expect(homeBlocks.some(block => block.data['@type'] === 'BreadcrumbList')).toBeFalsy()
  for (const [pathName] of publicPages.slice(1)) {
    const blocks = await jsonLdBlocks(pathName)
    expect(blocks.some(block => block.id === 'lipahub-page-jsonld')).toBeTruthy()
    expect(blocks.some(block => block.data['@type'] === 'FAQPage')).toBeFalsy()
    const breadcrumb = blocks.find(block => block.id === 'lipahub-breadcrumb-jsonld')?.data
    expect(breadcrumb?.['@type']).toBe('BreadcrumbList')
    expect((breadcrumb as { itemListElement: { item: string }[] }).itemListElement[1].item).toBe(`${site}${pathName}`)
  }
})

test('sitemap and robots match the prerendered public routes', async () => {
  const sitemap = await readFile(path.join(distPath, 'sitemap.xml'), 'utf8')
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  expect(locations.sort()).toEqual(publicPages.map(([pathName]) => `${site}${pathName}`).sort())
  const robots = await readFile(path.join(distPath, 'robots.txt'), 'utf8')
  for (const agent of ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot']) expect(robots).toContain(`User-agent: ${agent}`)
  for (const agent of ['OAI-SearchBot', 'ChatGPT-User']) {
    const group = robots.split(`User-agent: ${agent}\n`)[1]?.split('\n\n')[0] ?? ''
    expect(group).toContain('Allow: /')
    expect(group).not.toMatch(/Disallow: \/\s*$/)
  }
})

test('generated private fallback is noindex and free of private or FAQ content', async () => {
  const html = await readFile(path.join(distPath, 'private.html'), 'utf8')
  expect(html).toContain('<title>Private Area | LipaHub</title>')
  expect(html).toContain('<meta name="robots" content="noindex,nofollow" />')
  expect(html).toContain('<div id="root"></div>')
  expect(html).not.toContain('<link rel="canonical"')
  expect(html).not.toContain('id="lipahub-page-jsonld"')
  expect(html).not.toContain('FAQPage')
  expect(html).not.toContain('Member Dashboard | LipaHub')
  expect(html).not.toContain('Admin Console | LipaHub')
})

test('Vercel serves prerendered public files and isolates private routes', async () => {
  const config = JSON.parse(await readFile(path.resolve(process.cwd(), 'vercel.json'), 'utf8'))
  const rewrites = (config.rewrites ?? []) as { source: string; destination: string }[]
  expect(rewrites.some(rewrite => rewrite.source === '/:path*')).toBeFalsy()
  for (const [pathName] of publicPages) {
    if (pathName === '/') continue
    expect(rewrites.find(rewrite => rewrite.source === pathName)?.destination, pathName).toBe(`/${pathName.slice(1)}.html`)
  }
  for (const source of ['/login', '/register', '/forgot-password', '/reset-password', '/activate-account', '/dashboard', '/dashboard/:path*', '/admin', '/admin/:path*', '/i/:path*']) {
    expect(rewrites.find(rewrite => rewrite.source === source)?.destination, source).toBe('/private.html')
  }
  const noindexSources = (config.headers ?? [])
    .filter((item: { headers?: { key: string }[] }) => item.headers?.some(header => header.key === 'X-Robots-Tag'))
    .map((item: { source: string }) => item.source)
  expect(noindexSources).toContain('/dashboard')
  expect(noindexSources).toContain('/admin')
})

test('global positioning and target keywords are visible', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('meta[name="keywords"]')).toHaveAttribute('content', /LipaHub Global/)
  await expect(page.locator('meta[name="keywords"]')).toHaveAttribute('content', /best paying jobs in the whole world/)
  await expect(page.getByRole('heading', { name: 'One hub. Global access.' })).toBeVisible()
  await page.goto('/global')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('global learning')
  for (const text of ['Open worldwide', 'earn online', 'Akazikeza', 'best-paying jobs in the whole world', 'LipaHub Business']) await expect(page.locator('main')).toContainText(text)
  await page.goto('/online-work')
  await expect(page.locator('main')).toContainText('best-paying jobs in East Africa, Africa or the whole world')
})

test('welcome page keeps the responsive landing layout and navigation usable', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Take LipaHub with you')).toBeVisible()
  await expect(page.locator('.install-banner')).toBeVisible()
  await expect(page.getByRole('heading', { name: /Learn, connect and explore something new/ })).toBeVisible()
  await expect(page.locator('.landing-feature')).toHaveCount(7)
  await expect(page.locator('.public-nav-links a')).toHaveText(['Ways to Earn', 'How It Works', 'Activation Fee', 'FAQ'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.evaluate(() => window.scrollTo(0, 1000))
  await expect.poll(() => page.locator('.landing-header').evaluate(element => Math.round(element.getBoundingClientRect().top))).toBe(58)
  await expect(page.locator('.landing-header')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  if ((page.viewportSize()?.width ?? 0) > 900) {
    const hero = await page.locator('.landing-hero').boundingBox()
    const card = await page.locator('.wallet').boundingBox()
    expect(hero?.height).toBeGreaterThanOrEqual(625)
    expect(hero?.height).toBeLessThanOrEqual(655)
    expect(card?.x).toBeGreaterThanOrEqual(700)
    expect(card?.x).toBeLessThanOrEqual(730)
    expect(card?.y).toBeGreaterThanOrEqual(220)
    expect(card?.y).toBeLessThanOrEqual(255)
    expect(card?.width).toBeGreaterThanOrEqual(450)
    expect(card?.width).toBeLessThanOrEqual(490)
    expect(card?.height).toBeGreaterThanOrEqual(390)
    expect(card?.height).toBeLessThanOrEqual(420)
    await expect(page.locator('.landing-menu-button')).toBeHidden()
  } else if ((page.viewportSize()?.width ?? 0) <= 700) {
    const card = await page.locator('.wallet').boundingBox()
    expect(card?.width).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) - 42)
    expect(card?.width).toBeLessThanOrEqual((page.viewportSize()?.width ?? 0) - 38)
    expect(card?.height).toBeGreaterThanOrEqual(425)
    expect(card?.height).toBeLessThanOrEqual(455)
  }
  if ((page.viewportSize()?.width ?? 0) <= 700) {
    await page.getByRole('button', { name: 'Open navigation' }).click()
    await expect(page.locator('.landing-mobile-nav').getByRole('link', { name: 'Register Free' })).toBeVisible()
    await expect(page.locator('.landing-mobile-nav').getByRole('link', { name: 'Activation Fee' })).toBeVisible()
    await page.getByRole('link', { name: 'Activation Fee' }).click()
    await expect(page).toHaveURL(/#fees$/)
    await page.getByRole('button', { name: 'Open navigation' }).click()
    await page.getByRole('link', { name: 'How It Works' }).click()
    await expect(page).toHaveURL(/#how$/)
    await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible()
  } else {
    for (const [label, hash, section] of [['Ways to Earn', '#earn', '#explore'], ['How It Works', '#how', '#how-it-works'], ['Activation Fee', '#fees', '#fees'], ['FAQ', '#faq', '#questions']]) {
      await page.getByRole('link', { name: label, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`${hash}$`))
      await expect(page.locator(section)).toBeVisible()
    }
  }
})

test('country picker carries the selected flag identity through the splash theme', async ({ page }) => {
  await page.goto('/?country=rw')
  await expect(page.locator('.landing-brand .brand-location')).toContainText('RWANDA')
  await expect(page.locator('.hero-flag-watermark [aria-label="Rwanda"]')).toBeVisible()
  await page.getByRole('button', { name: 'Country and language: Rwanda, EN' }).click()
  await expect(page.locator('.landing-country-grid button')).toHaveCount(22)
  await page.locator('.landing-country-grid button').filter({ hasText: 'Kenya' }).click()
  await expect(page).toHaveURL(/country=ke/)
  await expect(page.locator('.landing-brand .brand-location')).toContainText('KENYA')
  await expect(page.locator('.hero-copy .eyebrow')).toContainText('LIPAHUB KENYA')
  await expect(page.locator('.hero-flag-watermark [aria-label="Kenya"]')).toBeVisible()
  expect(await page.locator('.landing-redesign').evaluate(element => getComputedStyle(element).getPropertyValue('--landing-country-primary').trim())).toBe('#000')

  await page.setViewportSize({ width: 320, height: 740 })
  await page.getByRole('button', { name: 'Country and language: Kenya, EN' }).click()
  const menu = await page.locator('.landing-country-menu').boundingBox()
  expect(menu).not.toBeNull()
  expect(menu!.x).toBeGreaterThanOrEqual(0)
  expect(menu!.x + menu!.width).toBeLessThanOrEqual(320)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('private and auth routes are excluded from search', async ({ page }) => {
  for (const path of ['/login', '/register', '/forgot-password', '/reset-password', '/activate-account', '/dashboard', '/admin', '/i/abc12345', '/this-does-not-exist']) {
    await page.goto(path)
    await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute('content', 'noindex,nofollow')
  }
})

test('robots.txt, sitemap.xml and social image are published', async ({ request }) => {
  const robots = await request.get('/robots.txt')
  expect(robots.ok()).toBeTruthy()
  const robotsText = await robots.text()
  expect(robotsText).toContain(`Sitemap: ${site}/sitemap.xml`)
  for (const path of ['/dashboard', '/admin', '/login', '/register', '/i/']) expect(robotsText).toContain(`Disallow: ${path}`)
  for (const agent of ['OAI-SearchBot', 'ChatGPT-User']) expect(robotsText).toContain(`User-agent: ${agent}`)
  expect(robotsText).not.toMatch(/User-agent: (OAI-SearchBot|ChatGPT-User)\s*\n\s*Disallow: \/\s*$/m)

  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.ok()).toBeTruthy()
  const sitemapText = await sitemap.text()
  for (const path of ['/', '/about', '/global', '/east-africa', '/online-work', '/business', '/install', '/terms', '/privacy']) expect(sitemapText).toContain(`<loc>${site}${path}</loc>`)
  expect(robotsText).not.toContain('lipahub1.vercel.app')
  expect(sitemapText).not.toContain('lipahub1.vercel.app')

  const image = await request.get('/og-image.png')
  expect(image.ok()).toBeTruthy()
  expect(image.headers()['content-type']).toContain('image/png')
  expect((await image.body()).length).toBeGreaterThan(1000)
})

test('new guide pages remain usable at the smallest supported width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  for (const [path] of publicPages) {
    await page.goto(path)
    await expect(page.locator('main h1')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} overflows at 320px`).toBeTruthy()
  }
})
