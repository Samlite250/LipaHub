import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { defaultImage, seoBreadcrumbFor, seoEntryFor, siteUrl } from './seo-config'

function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    document.head.appendChild(element)
  }
  element.content = content
}

function setCanonical(href: string) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!element) {
    element = document.createElement('link')
    element.rel = 'canonical'
    document.head.appendChild(element)
  }
  element.href = href
}

function setPageJsonLd(data?: Record<string, unknown>) {
  const existing = document.getElementById('lipahub-page-jsonld')
  if (!data) { existing?.remove(); return }
  const script = existing instanceof HTMLScriptElement ? existing : document.createElement('script')
  script.id = 'lipahub-page-jsonld'
  script.type = 'application/ld+json'
  script.textContent = JSON.stringify(data)
  if (!existing) document.head.appendChild(script)
}

function setBreadcrumbJsonLd(data?: Record<string, unknown>) {
  const existing = document.getElementById('lipahub-breadcrumb-jsonld')
  if (!data) { existing?.remove(); return }
  const script = existing instanceof HTMLScriptElement ? existing : document.createElement('script')
  script.id = 'lipahub-breadcrumb-jsonld'
  script.type = 'application/ld+json'
  script.textContent = JSON.stringify(data)
  if (!existing) document.head.appendChild(script)
}

export function SeoManager() {
  const { pathname } = useLocation()
  useEffect(() => {
    const entry = seoEntryFor(pathname)
    const canonical = entry.path === '/' ? `${siteUrl}/` : `${siteUrl}${entry.path}`
    document.title = entry.title
    setMeta('name', 'description', entry.description)
    setMeta('name', 'language', 'English')
    setMeta('name', 'robots', entry.noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1')
    setMeta('property', 'og:type', entry.type ?? 'website')
    setMeta('property', 'og:site_name', 'LipaHub')
    setMeta('property', 'og:locale', 'en_US')
    setMeta('property', 'og:title', entry.title)
    setMeta('property', 'og:description', entry.description)
    setMeta('property', 'og:url', canonical)
    setMeta('property', 'og:image', defaultImage)
    setMeta('property', 'og:image:alt', 'LipaHub — learn, connect and explore worldwide')
    setMeta('name', 'twitter:card', 'summary_large_image')
    setMeta('name', 'twitter:title', entry.title)
    setMeta('name', 'twitter:description', entry.description)
    setMeta('name', 'twitter:image', defaultImage)
    setMeta('name', 'twitter:image:alt', 'LipaHub — learn, connect and explore worldwide')
    setCanonical(canonical)
    setPageJsonLd(entry.jsonLd)
    setBreadcrumbJsonLd(seoBreadcrumbFor(entry))
  }, [pathname])
  return null
}
