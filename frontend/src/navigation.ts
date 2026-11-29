import { LayoutDashboard, Bot, MessageCircle, Ticket, Wallet, UserRoundCheck, Trophy, Landmark, Gift, Users, History, GraduationCap, ClipboardList, FileText, Megaphone, Share2, BookOpen, ShoppingBag, UserRound, LifeBuoy, Tv, Dices, Smartphone, Briefcase, Clapperboard, RotateCcw, Building2, TrendingUp, type LucideIcon } from 'lucide-react'
import type { TranslationKey } from './i18n'
import { normalizeCountry } from './domain/countries'

type NavigationItem = { path: string; key?: TranslationKey; label?: string; icon: LucideIcon; color: string }
type NavigationGroup = { group: TranslationKey; items: NavigationItem[] }
export const navigation: NavigationGroup[] = [
  { group: 'main' as TranslationKey, items: [
    { path: '', key: 'dashboard' as TranslationKey, icon: LayoutDashboard, color: 'indigo' },
    { path: 'robots', key: 'roboticPlansNav', icon: Bot, color: 'teal' },
    { path: 'trading', key: 'trading' as TranslationKey, icon: Bot, color: 'violet' },
    { path: 'chat', key: 'chat' as TranslationKey, icon: MessageCircle, color: 'teal' },
  ] },
  { group: 'accounts' as TranslationKey, items: [
    { path: 'voucher', key: 'voucher' as TranslationKey, icon: Ticket, color: 'pink' },
    { path: 'deposit', key: 'deposit' as TranslationKey, icon: Wallet, color: 'blue' },
    { path: 'pay-for-client', key: 'payForClient', icon: UserRoundCheck, color: 'red' },
    { path: 'ranks', key: 'ranks' as TranslationKey, icon: Trophy, color: 'green' },
    { path: 'withdraw', key: 'withdraw' as TranslationKey, icon: Landmark, color: 'violet' },
    { path: 'claim-bonus', key: 'claimBonus', icon: Gift, color: 'teal' },
    { path: 'investments', label: 'Investments', icon: TrendingUp, color: 'green' },
    { path: 'invite-earn', label: 'Invite & Earn', icon: Share2, color: 'green' },
    { path: 'referrals', key: 'team', icon: Users, color: 'amber' },
    { path: 'transactions', key: 'transactionHistory', icon: History, color: 'amber' },
    { path: 'reversals', key: 'reversals', icon: RotateCcw, color: 'red' },
  ] },
  { group: 'explore' as TranslationKey, items: [
    { path: 'courses', key: 'courses' as TranslationKey, icon: GraduationCap, color: 'blue' },
    { path: 'surveys', key: 'surveys' as TranslationKey, icon: ClipboardList, color: 'pink' },
    { path: 'articles', key: 'articleTasks', icon: FileText, color: 'teal' },
    { path: 'ads', key: 'adTasks', icon: Megaphone, color: 'amber' },
    { path: 'social', key: 'socialMediaTasks', icon: Share2, color: 'violet' },
    { path: 'ebooks', key: 'businessEbooks', icon: BookOpen, color: 'indigo' },
    { path: 'shop', key: 'shop', icon: ShoppingBag, color: 'green' },
    { path: 'language-teaching', key: 'teachKinyarwanda', icon: MessageCircle, color: 'red' },
    { path: 'foreigners', key: 'chatWithForeigners', icon: Users, color: 'green' },
    { path: 'digital-marketing', key: 'digitalMarketing', icon: Briefcase, color: 'blue' },
    { path: 'forex-lessons', key: 'forexLessons', icon: GraduationCap, color: 'violet' },
    { path: 'videos', key: 'videosReels', icon: Tv, color: 'red' },
    { path: 'movies', key: 'movies', icon: Clapperboard, color: 'pink' },
    { path: 'games', key: 'gamesTrivia', icon: Dices, color: 'amber' },
    { path: 'airtime', key: 'buyAirtime', icon: Smartphone, color: 'green' },
  ] },
  { group: 'settings' as TranslationKey, items: [
    { path: 'profile', key: 'profile' as TranslationKey, icon: UserRound, color: 'blue' },
    { path: 'support', key: 'support' as TranslationKey, icon: LifeBuoy, color: 'pink' },
  ] },
]
export const rwandaNavigation: NavigationGroup[] = [
  { group: 'main', items: [
    { path: '', key: 'dashboard', icon: LayoutDashboard, color: 'indigo' },
    { path: 'trading', key: 'trading', icon: Bot, color: 'violet' },
  ] },
  { group: 'accounts', items: [
    { path: 'voucher', key: 'voucher', icon: Ticket, color: 'pink' },
    { path: 'deposit', key: 'deposit', icon: Wallet, color: 'blue' },
    { path: 'pay-for-client', key: 'payForClient', icon: UserRoundCheck, color: 'red' },
    { path: 'withdraw', key: 'withdraw', icon: Landmark, color: 'violet' },
    { path: 'investments', label: 'Investments', icon: TrendingUp, color: 'green' },
    { path: 'whatsapp', label: 'Whatsapp', icon: MessageCircle, color: 'indigo' },
    { path: 'benefits', label: 'Benefits', icon: Gift, color: 'amber' },
    { path: 'referrals', key: 'team', icon: Users, color: 'amber' },
    { path: 'account-tools', key: 'accounts', icon: Building2, color: 'pink' },
  ] },
  { group: 'products', items: [
    { path: 'learning-services', label: 'Learning & services', icon: GraduationCap, color: 'blue' },
    { path: 'creator-earnings', label: 'Creator earnings', icon: Megaphone, color: 'amber' },
    { path: 'games-entertainment', label: 'Games & entertainment', icon: Dices, color: 'pink' },
    { path: 'shop-category', label: 'Shop', icon: ShoppingBag, color: 'red' },
  ] },
  { group: 'settings', items: [
    { path: 'profile', key: 'profile', icon: UserRound, color: 'amber' },
    { path: 'support', label: 'Contact US', icon: LifeBuoy, color: 'pink' },
  ] },
]
export function navigationForCountry(country: unknown) { return normalizeCountry(country) === 'Rwanda' ? rwandaNavigation : navigation }
export type NavigationChild = { path: string; label: string; children?: NavigationChild[] }
export const navigationChildren: Record<string, NavigationChild[]> = {
  'account-tools': [{ path: 'reversals', label: 'Reversals' }],
  voucher: [{ path: 'voucher', label: 'Buy Voucher' }, { path: 'voucher/history', label: 'History' }],
  withdraw: [
    { path: 'withdraw', label: 'Withdraw' },
    { path: 'withdraw/youtube', label: 'Withdraw Youtube' },
    { path: 'withdraw/trivia', label: 'Withdraw Trivia' },
    { path: 'withdraw/games', label: 'Withdraw Games' },
    { path: 'withdraw/tiktok', label: 'Withdraw Tiktok' },
    { path: 'withdraw/socials', label: 'Withdraw Socials' },
    { path: 'withdraw/chat', label: 'Withdraw from Chat' },
    { path: 'withdraw/history', label: 'Withdraw History' },
  ],
  referrals: [1, 2, 3].map(level => ({
    path: `referrals/level-${level}`, label: `Level ${level}`,
    children: [
      { path: `referrals/level-${level}/active`, label: 'Active' },
      { path: `referrals/level-${level}/inactive`, label: 'Inactive' },
    ],
  })),
}
const forexLessonChildren: NavigationChild[] = [
  { path: 'forex-lessons/register-account', label: 'Register Account' },
  { path: 'forex-lessons/forex-lessons', label: 'Forex Lessons' },
]
const aviatorChildren: NavigationChild[] = [
  { path: 'aviator/play-now', label: 'Play Now' },
  { path: 'aviator/aviator-revshare', label: 'Aviator REVSHARE' },
]
const spinChildren: NavigationChild[] = [
  { path: 'spin/spin-now', label: 'Spin Now' },
  { path: 'spin/free-spin', label: 'Free Spin' },
]
const fixedBetChildren: NavigationChild[] = [{ path: 'fixed-bets/fixed-bets', label: 'Fixed Bets' }]
const movieChildren: NavigationChild[] = [{ path: 'movies/watch-movie', label: 'Watch Movie' }]
const metaAdsChildren: NavigationChild[] = [
  { path: 'meta-ads/facebook-ads', label: 'Facebook ADs' },
  { path: 'meta-ads/instagram-ads', label: 'Instagram ADs' },
]
const reelChildren: NavigationChild[] = [{ path: 'reels/show-reels', label: 'Show Reels' }]
const articleChildren: NavigationChild[] = [
  { path: 'articles/post-articles', label: 'Post Articles' },
  { path: 'articles/all-articles', label: 'All Articles' },
]
const tiktokChildren: NavigationChild[] = [
  { path: 'tiktok/earn', label: 'Earn' },
  { path: 'tiktok/followers-likes', label: 'Get Followers/likes' },
]
const youtubeChildren: NavigationChild[] = [
  { path: 'youtube/earn', label: 'Youtube Earn' },
  { path: 'youtube/views', label: 'Youtube Views' },
]
const surveyChildren: NavigationChild[] = [
  { path: 'surveys/survey', label: 'Survey' },
  { path: 'surveys/survey-history', label: 'Survey History' },
]
const shopCategoryChildren: NavigationChild[] = [{ path: 'shop', label: 'FREE SHOP', children: [{ path: 'shop/easyduka', label: 'EASYDUKA' }] }]
export const rwandaNavigationChildren: Record<string, NavigationChild[]> = {
  benefits: [
    { path: 'ranks', label: 'Ranks' },
    { path: 'claim-bonus', label: 'Claim Bonus' },
  ],
  'learning-services': [
    { path: 'language-teaching', label: 'Teach Kinyarwanda' },
    { path: 'foreigners', label: 'Chat with Foreigners' },
    { path: 'digital-marketing', label: 'Digital Marketing' },
    { path: 'forex-lessons', label: 'Forex Lessons', children: forexLessonChildren },
    { path: 'ebooks', label: 'Business Ebooks' },
    { path: 'airtime', label: 'Buy Airtime' },
  ],
  'creator-earnings': [
    { path: 'articles', label: 'Articles', children: articleChildren },
    { path: 'ads', label: 'Ads Earnings' },
    { path: 'meta-ads', label: 'Meta ADS', children: metaAdsChildren },
    { path: 'tiktok', label: 'Tiktok Earn', children: tiktokChildren },
    { path: 'youtube', label: 'Youtube Earn', children: youtubeChildren },
    { path: 'whatsapp-earn', label: 'Whatsapp Earn' },
    { path: 'surveys', label: 'Survey Challenge', children: surveyChildren },
  ],
  'games-entertainment': [
    { path: 'aviator', label: 'Aviator', children: aviatorChildren },
    { path: 'spin', label: 'Spin & Win', children: spinChildren },
    { path: 'fixed-bets', label: 'Fixed Bets', children: fixedBetChildren },
    { path: 'soccer', label: 'Soccer' },
    { path: 'movies', label: 'Movies', children: movieChildren },
    { path: 'reels', label: 'Reels', children: reelChildren },
  ],
  'shop-category': shopCategoryChildren,
  'forex-lessons': forexLessonChildren,
  aviator: aviatorChildren,
  spin: spinChildren,
  'fixed-bets': fixedBetChildren,
  shop: [{ path: 'shop/easyduka', label: 'EASYDUKA' }],
  movies: movieChildren,
  'meta-ads': metaAdsChildren,
  reels: reelChildren,
  articles: articleChildren,
  tiktok: tiktokChildren,
  youtube: youtubeChildren,
  surveys: surveyChildren,
}
export function navigationChildrenForCountry(country: unknown) {
  return normalizeCountry(country) === 'Rwanda' ? { ...navigationChildren, ...rwandaNavigationChildren } : navigationChildren
}
function flattenChildren(items: NavigationChild[]): NavigationChild[] { return items.flatMap(item => [item, ...flattenChildren(item.children || [])]) }
export const allNavigation: NavigationItem[] = [...navigation.flatMap(group => group.items), ...rwandaNavigation.flatMap(group => group.items), ...flattenChildren([...Object.values(navigationChildren), ...Object.values(rwandaNavigationChildren)].flat()).map(item => ({ ...item, icon: History, color: 'teal' }))]
