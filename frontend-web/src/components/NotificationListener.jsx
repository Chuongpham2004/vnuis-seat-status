import { useAuth } from '../auth/AuthContext'
import { formatTime } from '../lib/format'
import { useSubscription } from '../realtime/RealtimeContext'
import { useToast } from './Toasts'

// Vietnamese titles for /user/queue/notifications types (the backend message is shown underneath).
const TITLES = {
  RESERVATION_CREATED: ['Đặt chỗ thành công', 'good'],
  CHECKED_IN: ['Đã check-in', 'good'],
  CHECKED_OUT: ['Đã trả chỗ', 'info'],
  RESERVATION_EXPIRED: ['Lượt đặt đã hết hạn', 'critical'],
  AWAY_STARTED: ['Bạn đang tạm vắng', 'warning'],
  RETURNED: ['Chào mừng bạn quay lại', 'good'],
  AUTO_RELEASED: ['Ghế đã được giải phóng', 'critical'],
  CREDIT_CHANGED: ['Điểm uy tín thay đổi', 'info'],
  WAITLIST_OFFER: ['Đến lượt bạn: có ghế trống!', 'good'],
  WAITLIST_OFFER_EXPIRED: ['Bạn đã bỏ lỡ lời mời nhận ghế', 'warning'],
  WAITLIST_OFFER_LOST: ['Ghế vừa mời không còn trống', 'warning'],
  WAITLIST_CLOSED: ['Đã rời hàng chờ', 'info'],
  SEAT_RELEASED_BY_ADMIN: ['Thủ thư đã giải phóng ghế', 'warning'],
}

// Vietnamese text built from the payload; other types still show the backend message.
const MESSAGES = {
  WAITLIST_OFFER: (d) => `Ghế ${d.seatCode} được giữ riêng cho bạn đến ${formatTime(d.offerExpiresAt)}.`,
  WAITLIST_OFFER_EXPIRED: (d) =>
    d.stillWaiting ? 'Bạn được chuyển xuống cuối hàng chờ.' : 'Bạn đã bỏ lỡ hai lời mời nên rời hàng chờ.',
  WAITLIST_OFFER_LOST: (d) => `Ghế ${d.seatCode} vừa có người ngồi hoặc mất cảm biến. Bạn vẫn giữ vị trí trong hàng.`,
  WAITLIST_CLOSED: () => 'Chưa có ghế phù hợp trong thời gian chờ tối đa.',
}

/** Turns personal STOMP notifications into toasts. Renders nothing. */
export default function NotificationListener() {
  const { user } = useAuth()
  const { push } = useToast()
  useSubscription(
    '/user/queue/notifications',
    (n) => {
      if (!n) return
      const [title, tone] = TITLES[n.type] || [n.type, 'info']
      push({ title, message: MESSAGES[n.type]?.(n.data || {}) ?? n.message, tone, timeout: tone === 'critical' ? 12000 : 7000 })
    },
    Boolean(user),
  )
  return null
}
