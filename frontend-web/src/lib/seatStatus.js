// Seat states use the reserved status palette and always ship with an icon + label,
// so colour never carries the meaning alone.
import { t } from './i18n'

export const SEAT_STATUS = {
  AVAILABLE: { get label() { return t('Còn trống', 'Available') }, get short() { return t('Trống', 'Free') }, icon: '✓', className: 'status-available' },
  RESERVED: { get label() { return t('Đã đặt', 'Reserved') }, get short() { return t('Đặt', 'Held') }, icon: '◷', className: 'status-reserved' },
  OCCUPIED: { get label() { return t('Có người', 'Occupied') }, get short() { return t('Có người', 'Occupied') }, icon: '●', className: 'status-occupied' },
  AWAY: { get label() { return t('Tạm vắng', 'Away') }, get short() { return t('Vắng', 'Away') }, icon: '⏸', className: 'status-away' },
}

export const SEAT_STATUS_ORDER = ['AVAILABLE', 'RESERVED', 'OCCUPIED', 'AWAY']

/** An AVAILABLE seat held for an invited student. Not a backend status: see seat.offeredUntil. */
export const OFFERED_META = { get label() { return t('Đang mời hàng chờ', 'Offered to waitlist') }, get short() { return t('Mời', 'Offer') }, icon: '⏳', className: 'status-offered' }

export function seatMeta(seat) {
  return seat.status === 'AVAILABLE' && seat.offeredUntil ? OFFERED_META : seatStatusMeta(seat.status)
}

export function seatStatusMeta(status) {
  return SEAT_STATUS[status] || { label: status || '—', short: status || '—', icon: '?', className: '' }
}

export const RESERVATION_STATUS = {
  PENDING: { get label() { return t('Chờ check-in', 'Awaiting check-in') }, tone: 'warning' },
  ACTIVE: { get label() { return t('Đang sử dụng', 'In use') }, tone: 'good' },
  COMPLETED: { get label() { return t('Hoàn thành', 'Completed') }, tone: 'neutral' },
  EXPIRED_NO_SHOW: { get label() { return t('Không đến (quá hạn)', 'No-show (expired)') }, tone: 'critical' },
  AUTO_RELEASED_AWAY: { get label() { return t('Tự giải phóng (vắng lâu)', 'Auto-released (away too long)') }, tone: 'serious' },
  CANCELLED: { get label() { return t('Đã huỷ', 'Cancelled') }, tone: 'neutral' },
}

export const BOOKING_SOURCE = {
  get APP_MAP() { return t('Bản đồ', 'Map') },
  get AI_CHATBOT() { return t('Trợ lý AI', 'AI assistant') },
  get WALK_IN() { return t('Ngồi trực tiếp', 'Walk-in') },
  get WAITLIST() { return t('Hàng chờ', 'Waitlist') },
}

export const SEAT_TYPE = {
  get SINGLE() { return t('Ghế đơn', 'Single seat') },
  get GROUP_TABLE() { return t('Bàn nhóm', 'Group table') },
}

/** Zone identity colours: categorical slots 1-3 (validated all-pairs, light surface). */
export const ZONE_COLORS = { A: 'var(--series-1)', B: 'var(--series-2)', C: 'var(--series-3)' }

export function zoneColor(code) {
  return ZONE_COLORS[code] || 'var(--ink-muted)'
}

const ZONE_NAMES_EN = { A: 'Zone A - Quiet study', B: 'Zone B - Shared study', C: 'Zone C - Group study' }

/** Zone names come from the database in Vietnamese. */
export function zoneName(zone) {
  return t(zone.name, ZONE_NAMES_EN[zone.code] || zone.name)
}
