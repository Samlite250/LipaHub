# SEO setup

## Canonical domain

The build defaults to `https://www.lipahub1.com`. The root domain `https://lipahub1.com` should redirect to the www canonical origin. Set `VITE_SITE_URL` only when the canonical domain changes:

```powershell
$env:VITE_SITE_URL = "https://www.lipahub1.com"
npm run build
```

`VITE_SITE_URL` is used for canonical links, Open Graph URLs, `robots.txt` and `sitemap.xml`. Keep it consistent with the domain verified in Google Search Console.

`www.lipahub.com` is controlled by a different site. Do not use it as the canonical domain or copy its content.

## Positioning

LipaHub is presented as a global learning and community platform built in East Africa. Public copy must say it is open worldwide while keeping country-specific payment, activation and withdrawal claims accurate.

Primary keyword themes:

- LipaHub, LipaHub1, LipaHub Global, LipaHub Business
- online work worldwide, remote work, digital skills
- earn online, Akazikeza
- best-paying jobs in the whole world, best-paying jobs in East Africa
- LipaHub Rwanda, Uganda, Kenya and Burundi

Do not promise jobs, guaranteed income, investment returns or payment coverage that is not live.

## Implemented

- Unique titles, descriptions, canonical links, Open Graph and Twitter metadata for public routes.
- Public content routes: `/about`, `/global`, `/east-africa`, `/online-work`, `/business`, `/install`, `/terms`, `/privacy`.
- JSON-LD for the organization, website, web application, homepage FAQ and public guide pages.
- Generated `robots.txt` and `sitemap.xml` from `frontend/vite-seo.ts`.
- `noindex,nofollow` and `X-Robots-Tag` protection for auth, member, admin, invitation and API routes.
- Exact-path SPA rewrites so unknown public URLs return 404, plus a redirect from `lipahub1.vercel.app` to the www canonical origin.
- 1200x630 social image at `frontend/public/og-image.png`.
- Internal links from the homepage navigation, global section and footer.
- Build-time React SSR prerendering for every public route. `frontend/prerender.tsx` writes route-specific HTML files, then the client hydrates the existing markup with `hydrateRoot`.
- Private and authenticated routes use a noindex `private.html` fallback with no canonical, no page JSON-LD and no prerendered member content.
- BreadcrumbList JSON-LD on public subpages. Homepage FAQPage JSON-LD stays only on `/`.
- Explicit `GPTBot` robots group, kept separate from `OAI-SearchBot` and `ChatGPT-User`.

## Prerendering architecture

`npm run build` runs TypeScript, Vite, then `npm run prerender --workspace frontend`. The prerender step loads the real application modules through Vite's SSR loader, renders each public route with `StaticRouter`, and injects route-specific title, description, robots, canonical, Open Graph, Twitter and JSON-LD tags into the Vite-generated HTML template. Public URLs are rewritten in `vercel.json` to those generated files, so crawlers receive correct metadata in the initial HTML without JavaScript. Unknown paths intentionally have no rewrite and return a real 404.

The application keeps browser-only state out of the first render so prerendered markup can hydrate cleanly. Stored language, theme, country and demo state are restored after mount. Private routes are never prerendered; they share a neutral noindex fallback and receive their actual content from the client app.

## International SEO

The interface offers language controls, but there are no separate French or Kinyarwanda URL variants with unique published content. Do not add `hreflang` annotations or duplicate translated URLs until genuine language-specific pages exist. Current implementation declares English content with `<html lang="en">`, `og:locale="en_US"`, a `language` meta tag and `inLanguage` values in structured data. Organization and WebSite structured data declare the verified international scope without claiming unmanaged local services.

## Search engines

1. Deploy the production build and confirm `/robots.txt`, `/sitemap.xml` and `/og-image.png` return 200.
2. Add `https://www.lipahub1.com` as a property in Google Search Console and Bing Webmaster Tools.
3. Verify ownership with DNS or the provided HTML verification method.
4. Submit `https://www.lipahub1.com/sitemap.xml`.
5. Use URL Inspection in Search Console after deploying new pages.
6. Monitor indexing, queries, Core Web Vitals and mobile usability.

## Content and authority

Technical SEO makes the site eligible to rank; it does not guarantee position 1. Ranking also depends on content quality, backlinks, brand searches, domain history and competition.

Prioritize:

- Accurate, original global and country pages for LipaHub.
- Practical online-work and digital-skills content that answers real questions without promising income.
- Consistent use of the LipaHub, LipaHub Global and LipaHub Business names.
- Links from relevant directories, community organizations, learning providers and partners worldwide.
- Regular publishing of useful guides rather than thin keyword pages.
- Search Console monitoring to improve pages that already receive impressions.

Do not create fake job listings, fake reviews, doorway pages, hidden text or guaranteed-earnings claims. These can cause manual actions and undermine trust.

## Validation

```powershell
npm run lint
npm run build
npx playwright test tests/seo.spec.ts
```

Inspect every generated public HTML file in `frontend/dist/` for its own title, description, canonical URL, Open Graph tags, Twitter tags and JSON-LD. Also check `frontend/dist/robots.txt`, `frontend/dist/sitemap.xml` and `frontend/dist/private.html`. The Playwright SEO suite reads these generated files directly and asserts metadata uniqueness, canonical correctness, structured-data scope, sitemap consistency and private-route isolation.
