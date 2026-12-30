import { useAuth } from '../auth/AuthContext'
import { formatTime } from '../lib/format'
import { useSubscription } from '../realtime/RealtimeContext'
import { useToast } from './Toasts'
import { t } from '../lib/i18n'

// Titles for /user/queue/notifications types (the backend message is shown underneath).
const TITLES = {
  RESERVATION_CREATED: [['Đặt chỗ thành công', 'Seat booked'], 'good'],
  CHECKED_IN: [['Đã check-in', 'Checked in'], 'good'],
  CHECKED_OUT: [['Đã trả chỗ', 'Checked out'], 'info'],
  RESERVATION_EXPIRED: [['Lượt đặt đã hết hạn', 'Booking expired'], 'critical'],
  AWAY_STARTED: [['Bạn đang tạm vắng', 'You are away'], 'warning'],
  RETURNED: [['Chào mừng bạn quay lại', 'Welcome back'], 'good'],
  AUTO_RELEASED: [['Ghế đã được giải phóng', 'Your seat was released'], 'critical'],
  CREDIT_CHANGED: [['Điểm uy tín thay đổi', 'Credit score changed'], 'info'],
  WAITLIST_OFFER: [['Đến lượt bạn: có ghế trống!', 'Your turn: a seat is free!'], 'good'],
  WAITLIST_OFFER_EXPIRED: [['Bạn đã bỏ lỡ lời mời nhận ghế', 'You missed a seat offer'], 'warning'],
  WAITLIST_OFFER_LOST: [['Ghế vừa mời không còn trống', 'The offered seat is no longer free'], 'warning'],
  WAITLIST_CLOSED: [['Đã rời hàng chờ', 'You left the waitlist'], 'info'],
  SEAT_RELEASED_BY_ADMIN: [['Thủ thư đã giải phóng ghế', 'A librarian released your seat'], 'warning'],
}

// Text built from the payload; other types still show the backend message.
const MESSAGES = {
  WAITLIST_OFFER: (d) => t(`Ghế ${d.seatCode} được giữ riêng cho bạn đến ${formatTime(d.offerExpiresAt)}.`, `Seat ${d.seatCode} is held for you until ${formatTime(d.offerExpiresAt)}.`),
  WAITLIST_OFFER_EXPIRED: (d) =>
    d.stillWaiting ? t('Bạn được chuyển xuống cuối hàng chờ.', 'You were moved to the end of the waitlist.') : t('Bạn đã bỏ lỡ hai lời mời nên rời hàng chờ.', 'You missed two offers, so you left the waitlist.'),
  WAITLIST_OFFER_LOST: (d) => t(`Ghế ${d.seatCode} vừa có người ngồi hoặc mất cảm biến. Bạn vẫn giữ vị trí trong hàng.`, `Seat ${d.seatCode} was just taken or its sensor went offline. You keep your place in the waitlist.`),
  WAITLIST_CLOSED: () => t('Chưa có ghế phù hợp trong thời gian chờ tối đa.', 'No suitable seat came up within the maximum waiting time.'),
}

/** Turns personal STOMP notifications into toasts. Renders nothing. */
export default function NotificationListener() {
  const { user } = useAuth()
  const { push } = useToast()
  useSubscription(
    '/user/queue/notifications',
    (n) => {
      if (!n) return
      const [title, tone] = TITLES[n.type] || [[n.type, n.type], 'info']
      push({ title: t(...title), message: MESSAGES[n.type]?.(n.data || {}) ?? n.message, tone, timeout: tone === 'critical' ? 12000 : 7000 })
    },
    Boolean(user),
  )
  return null
}
