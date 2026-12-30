// Two-language UI (Vietnamese by default, English). Both texts sit side by side where they are used:
//   t('Đăng nhập', 'Sign in')
// Module-level constants must read t() lazily (getter or function), not once at import time.
// App.jsx remounts the pages when the language changes, so everything is rendered again.
import { useSyncExternalStore } from 'react'

const KEY = 'library.lang'
const listeners = new Set()

function stored() {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'vi'
  } catch {
    return 'vi' // storage blocked
  }
}

let lang = stored()

export const getLang = () => lang
export const getLocale = () => (lang === 'en' ? 'en-GB' : 'vi-VN')
export const t = (vi, en) => (lang === 'en' ? en : vi)

/** Keep <html lang> (screen readers) and the tab title in step with the language. */
export function applyDocumentLang() {
  document.documentElement.lang = lang
  document.title = t('VNU-IS Library · Không gian tự học thông minh', 'VNU-IS Library · Smart study space')
}

export function setLang(next) {
  lang = next === 'en' ? 'en' : 'vi'
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // storage blocked: the choice lasts until the page is reloaded
  }
  applyDocumentLang()
  listeners.forEach((fn) => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useLang() {
  return useSyncExternalStore(subscribe, getLang)
}
