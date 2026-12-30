// Pure helpers for the live seat map (kept free of React so they are easy to test).
import { t } from './i18n'

/** Merge one /topic/seats message into the map, ignoring messages older than what we have. */
export function mergeSeat(seatsByCode, incoming) {
  if (!incoming?.seatCode) return seatsByCode
  const current = seatsByCode[incoming.seatCode]
  if (current?.updatedAt && incoming.updatedAt && new Date(incoming.updatedAt) < new Date(current.updatedAt)) {
    return seatsByCode
  }
  // Nulls are left out of the JSON, so a finished offer must be cleared explicitly.
  return { ...seatsByCode, [incoming.seatCode]: { ...current, offeredUntil: undefined, ...incoming } }
}

/** Held for a waitlisted student: AVAILABLE, but nobody else can book it. */
export function isOffered(seat) {
  return seat.status === 'AVAILABLE' && Boolean(seat.offeredUntil)
}

/** "khu A, có ổ điện" for waitlist criteria. */
export function describeCriteria({ zoneCode, quietZone, powerOutlet, seatType }) {
  const parts = [
    zoneCode && t(`khu ${zoneCode}`, `zone ${zoneCode}`),
    quietZone && t('khu yên tĩnh', 'quiet zone'),
    powerOutlet && t('có ổ điện', 'power outlet'),
    seatType === 'GROUP_TABLE' && t('bàn nhóm', 'group table'),
    seatType === 'SINGLE' && t('ghế đơn', 'single seat'),
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : t('ghế bất kỳ', 'any seat')
}

export function indexSeats(list) {
  const out = {}
  for (const s of list || []) out[s.seatCode] = s
  return out
}

/**
 * Zone counters derived from the live seats, same rules as backend-core's ZoneView:
 * occupancyRate = (OCCUPIED + AWAY) / total; RESERVED is counted separately and includes seats on offer.
 */
export function summariseZones(zones, seatsByCode) {
  const seats = Object.values(seatsByCode)
  return (zones || []).map((zone) => {
    const inZone = seats.filter((s) => s.zoneCode === zone.code)
    const count = (status) => inZone.filter((s) => s.status === status).length
    const total = inZone.length || zone.totalSeats || 0
    const reserved = count('RESERVED') + inZone.filter(isOffered).length
    const occupied = count('OCCUPIED')
    const away = count('AWAY')
    return {
      ...zone,
      totalSeats: total,
      available: total - reserved - occupied - away,
      reserved,
      occupied,
      away,
      occupancyRate: total ? (occupied + away) / total : 0,
      offlineDevices: inZone.filter((s) => !s.deviceOnline).length,
    }
  })
}

/** Seats of one zone laid out on their (coordX, coordY) grid. */
export function seatGrid(seats) {
  if (!seats.length) return { columns: 0, rows: 0, cells: [] }
  const columns = Math.max(...seats.map((s) => s.coordX)) + 1
  const rows = Math.max(...seats.map((s) => s.coordY)) + 1
  const cells = [...seats].sort((a, b) => a.coordY - b.coordY || a.coordX - b.coordX)
  return { columns, rows, cells }
}

export function filterSeats(seats, { quiet, power, type, onlyAvailable } = {}) {
  return seats.filter(
    (s) =>
      (!quiet || s.quietZone) &&
      (!power || s.hasPowerOutlet) &&
      (!type || s.seatType === type) &&
      (!onlyAvailable || (s.status === 'AVAILABLE' && !isOffered(s))),
  )
}
