import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { errorMessage } from '../errors'
import { formatDateTime, formatDuration } from '../format'
import { setLang, t, useLang } from '../i18n'
import { SEAT_STATUS, zoneName } from '../seatStatus'
import { describeCriteria } from '../seats'

afterEach(() => act(() => setLang('vi')))

it('switches texts, dates and shared labels, and remembers the choice', () => {
  expect(t('Xin chào', 'Hello')).toBe('Xin chào')
  expect(SEAT_STATUS.AWAY.label).toBe('Tạm vắng')
  setLang('en')
  expect(t('Xin chào', 'Hello')).toBe('Hello')
  expect(SEAT_STATUS.AWAY.label).toBe('Away')
  expect(errorMessage({ code: 'SEAT_NOT_FOUND' })).toBe('Seat not found.')
  expect(describeCriteria({ zoneCode: 'A', powerOutlet: true })).toBe('zone A, power outlet')
  expect(zoneName({ code: 'A', name: 'Khu A - Tự học yên tĩnh' })).toBe('Zone A - Quiet study')
  expect(formatDuration('2026-01-01T00:00:00Z', '2026-01-01T01:05:00Z')).toBe('1 h 5 min')
  expect(formatDateTime('2026-01-31T02:00:00Z')).toBe('31/01, 09:00')
  expect(localStorage.getItem('library.lang')).toBe('en')
  expect(document.documentElement.lang).toBe('en')
})

it('re-renders components that use the language', () => {
  function Probe() {
    return <p>{useLang()}</p>
  }
  render(<Probe />)
  act(() => setLang('en'))
  expect(screen.getByText('en')).toBeInTheDocument()
})
