import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { createServer } from 'vite'

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(here, 'dist')

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function jsonForScript(value: unknown) {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')
}

function canonicalFor(siteUrl: string, entryPath: string) {
  return entryPath === '/' ? `${siteUrl}/` : `${siteUrl}${entryPath}`
}

function routeHead(seo: Record<string, unknown>, entryPath: string) {
  const siteUrl = seo.siteUrl as string
  const defaultImage = seo.defaultImage as string
  const entry = (seo.seoEntryFor as (value: string) => { title: string; description: string; path: string; type?: 'website' | 'article'; noindex?: boolean; jsonLd?: Record<string, unknown> })(entryPath)
  const canonical = canonicalFor(siteUrl, entry.path)
  const imageAlt = 'LipaHub — learn, connect and explore worldwide'
  const tags = [
    `<title>${escapeHtml(entry.title)}</title>`,
    `<meta name="description" content="${escapeHtml(entry.description)}" />`,
    '<meta name="language" content="English" />',
    `<meta name="robots" content="${entry.noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'}" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    `<meta property="og:type" content="${entry.type ?? 'website'}" />`,
    '<meta property="og:site_name" content="LipaHub" />',
    '<meta property="og:locale" content="en_US" />',
    `<meta property="og:title" content="${escapeHtml(entry.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(entry.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${escapeHtml(defaultImage)}" />`,
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(entry.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(entry.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(defaultImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`,
  ]
  if (entry.jsonLd) tags.push(`<script id="lipahub-page-jsonld" type="application/ld+json">${jsonForScript(entry.jsonLd)}</script>`)
  const breadcrumb = (seo.seoBreadcrumbFor as (value: typeof entry) => Record<string, unknown> | undefined)(entry)
  if (breadcrumb) tags.push(`<script id="lipahub-breadcrumb-jsonld" type="application/ld+json">${jsonForScript(breadcrumb)}</script>`)
  return tags
}

function privateHead() {
  return [
    '<title>Private Area | LipaHub</title>',
    '<meta name="description" content="Private LipaHub member area." />',
    '<meta name="language" content="English" />',
    '<meta name="robots" content="noindex,nofollow" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="LipaHub" />',
    '<meta name="twitter:card" content="noindex" />',
  ]
}

function replaceHead(template: string, tags: string[]) {
  const start = template.indexOf('<head>')
  const end = template.indexOf('</head>', start)
  if (start < 0 || end < 0) throw new Error('Built index.html has no head element')
  const head = template.slice(start + '<head>'.length, end)
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/<meta name="description"[^>]*>/g, '')
    .replace(/<meta name="language"[^>]*>/g, '')
    .replace(/<meta name="robots"[^>]*>/g, '')
    .replace(/<meta property="og:[^"]+"[^>]*>/g, '')
    .replace(/<meta name="twitter:[^"]+"[^>]*>/g, '')
    .replace(/<link rel="canonical"[^>]*>/g, '')
    .replace(/<script id="lipahub-page-jsonld"[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<script id="lipahub-breadcrumb-jsonld"[^>]*>[\s\S]*?<\/script>/g, '')
  return `${template.slice(0, start + '<head>'.length)}${head}\n    ${tags.join('\n    ')}\n  ${template.slice(end)}`
}

function replaceRoot(template: string, markup: string) {
  if (!template.includes('<div id="root"></div>')) throw new Error('Built index.html has no empty root element')
  return template.replace('<div id="root"></div>', `<div id="root">${markup}</div>`)
}

const server = await createServer({
  configFile: path.join(here, 'vite.config.ts'),
  root: here,
  mode: 'production',
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const [appModule, stateModule, installModule, seoModule, seoConfigModule] = await Promise.all([
    server.ssrLoadModule('/src/App.tsx'),
    server.ssrLoadModule('/src/state.tsx'),
    server.ssrLoadModule('/src/InstallAppContext.tsx'),
    server.ssrLoadModule('/src/lib/seo-config.ts'),
    server.ssrLoadModule('/vite-seo.ts'),
  ])
  const routes = seoConfigModule.seoRoutes as { path: string }[]
  const template = await readFile(path.join(dist, 'index.html'), 'utf8')
  await mkdir(dist, { recursive: true })

  for (const route of routes) {
    const markup = renderToString(createElement(StaticRouter, { location: route.path },
      createElement(stateModule.AppProvider, null,
        createElement(installModule.InstallAppProvider, null,
          createElement(appModule.App),
        ),
      ),
    ))
    const html = replaceRoot(replaceHead(template, routeHead(seoModule, route.path)), markup)
    const fileName = route.path === '/' ? 'index.html' : `${route.path.slice(1)}.html`
    await writeFile(path.join(dist, fileName), html)
  }

  await writeFile(path.join(dist, 'private.html'), replaceRoot(replaceHead(template, privateHead()), ''))
  console.log(`Prerendered ${routes.length} public routes plus private.html`)
} finally {
  await server.close()
}
