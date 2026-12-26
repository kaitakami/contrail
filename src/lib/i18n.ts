import { Fragment, createElement, type ReactNode } from 'react'
import { en } from '../locales/en.ts'
import { setCityNames } from './airports.ts'

export type Key = keyof typeof en
export type Dict = Record<Key, string>

/** To add a language: copy locales/en.ts, translate it, and add one line here. */
export const LANGS = {
  en: { name: 'English', load: async () => ({ dict: en as Dict, cities: {} as Record<string, string> }) },
  es: { name: 'Español', load: async () => ({ dict: (await import('../locales/es.ts')).es, cities: (await import('../data/cities/es.json')).default }) },
  fr: { name: 'Français', load: async () => ({ dict: (await import('../locales/fr.ts')).fr, cities: (await import('../data/cities/fr.json')).default }) },
  de: { name: 'Deutsch', load: async () => ({ dict: (await import('../locales/de.ts')).de, cities: (await import('../data/cities/de.json')).default }) },
  it: { name: 'Italiano', load: async () => ({ dict: (await import('../locales/it.ts')).it, cities: (await import('../data/cities/it.json')).default }) },
  pt: { name: 'Português', load: async () => ({ dict: (await import('../locales/pt.ts')).pt, cities: (await import('../data/cities/pt.json')).default }) },
  ja: { name: '日本語', load: async () => ({ dict: (await import('../locales/ja.ts')).ja, cities: (await import('../data/cities/ja.json')).default }) },
  ko: { name: '한국어', load: async () => ({ dict: (await import('../locales/ko.ts')).ko, cities: (await import('../data/cities/ko.json')).default }) },
  zh: { name: '简体中文', load: async () => ({ dict: (await import('../locales/zh.ts')).zh, cities: (await import('../data/cities/zh.json')).default }) },
}
export type Lang = keyof typeof LANGS

let dict: Dict = en
/** For numbers and dates. Follows the browser's region when it speaks the chosen language. */
export let locale = 'en-US'
let rules = new Intl.PluralRules(locale)
let regions = new Intl.DisplayNames([locale], { type: 'region' })

const wanted = () => (typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language])
export const firstLang = (): Lang => (wanted().map((l) => l.slice(0, 2)).find((l) => l in LANGS) as Lang) ?? 'en'

export async function setLang(lang: Lang) {
  const { dict: next, cities } = await LANGS[lang].load()
  dict = next
  locale = wanted().find((l) => l.startsWith(lang)) ?? { en: 'en-US', pt: 'pt-BR', zh: 'zh-CN' }[lang as string] ?? lang
  rules = new Intl.PluralRules(locale)
  regions = new Intl.DisplayNames([locale], { type: 'region' })
  setCityNames(cities)
  if (typeof document === 'undefined') return
  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang === 'pt' ? 'pt-BR' : lang
  document.title = `Contrail: ${t('land.title').replace(/[.。]$/, '')}`
}

type Vars = Record<string, string | number>
export const num = (n: number, digits = 0) => n.toLocaleString(locale, { maximumFractionDigits: digits })

export function t(key: Key, vars: Vars = {}): string {
  const forms = dict[key].split('|')
  const text = forms.length > 1 && typeof vars.n === 'number' && rules.select(vars.n) !== 'one' ? forms[1] : forms[0]
  return text.replace(/\{(\w+)\}/g, (_, k) => { const v = vars[k]; return typeof v === 'number' ? num(v, 1) : (v ?? '') })
}

/** Like t, for text with a link, bold or quiet part. */
export function rich(key: Key, vars: Vars = {}, link?: (s: string) => ReactNode): ReactNode {
  return t(key, vars).split(/(<[abi]>.*?<\/[abi]>)/).map((part, i) => {
    const m = part.match(/^<([abi])>(.*)<\/\1>$/)
    return createElement(Fragment, { key: i }, !m ? part : m[1] === 'a' ? (link?.(m[2]) ?? m[2]) : createElement(m[1] === 'b' ? 'b' : 'span', null, m[2]))
  })
}

/** Messages from the worker and the local helper arrive in English. */
export function translate(message: string): string {
  for (const k of Object.keys(en).filter((k) => /^(err|scan)\./.test(k)) as Key[]) {
    const names: string[] = []
    const pattern = en[k].replace(/[.*+?^$()[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, n) => (names.push(n), '(.+)'))
    const m = message.match(new RegExp(`^(?:${pattern})$`))
    if (m) return t(k, Object.fromEntries(names.map((n, i) => [n, m[i + 1]])))
  }
  return message
}

export const countryName = (c: string) => { try { return regions.of(c) ?? c } catch { return c } }
export const listOf = (items: string[]) => items.join(/^(ja|zh)/.test(locale) ? '、' : ', ')
export const route = (a: string, b: string) => `${a} ${t('routeWord')} ${b}`
