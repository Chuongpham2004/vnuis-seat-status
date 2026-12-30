import { useEffect, useState } from 'react'
import { useCountdown } from '../hooks/useCountdown'
import { useFaceBooking } from '../hooks/useFaceBooking'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatCountdown, formatTime } from '../lib/format'
import { describeCriteria, isOffered } from '../lib/seats'
import { useToast } from './Toasts'
import { t } from '../lib/i18n'

/** The student's place in the queue, or the seat being held for them. */
export function WaitlistEntryCard({ entry, onChange, onBooked }) {
  const { push } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const offered = entry.status === 'OFFERED'
  const secondsLeft = useCountdown(offered ? entry.offerExpiresAt : null)
  const expired = offered && secondsLeft === 0

  // The offer has run out: ask the server what happened, in case the notification was missed.
  useEffect(() => {
    if (!expired) return undefined
    const t = setTimeout(() => onChange?.(), 2000)
    return () => clearTimeout(t)
  }, [expired, onChange])

  const booking = useFaceBooking({
    onBooked: (r) => {
      push({ title: t(`Đã giữ ghế ${r.seatCode}`, `Booked seat ${r.seatCode}`), message: t('Hãy đến check-in trước khi hết giờ.', 'Please check in before the time runs out.'), tone: 'good' })
      onBooked?.(r)
    },
    onError: (e) => {
      setError(errorMessage(e))
      onChange?.()
    },
  })

  const leave = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.leaveWaitlist()
      onChange?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card p-5 space-y-3 border-l-4" style={{ borderLeftColor: 'var(--brass)' }} aria-label={t('Hàng chờ', 'Waitlist')}>
      {offered ? (
        <>
          <div>
            <p className="text-sm secondary">{t('Đến lượt bạn! Ghế đang được giữ riêng', 'Your turn! This seat is being held for you')}</p>
            <p className="text-4xl font-extrabold tracking-tight mt-1">{entry.offeredSeatCode}</p>
          </div>
          <div className="rounded-[var(--radius-md)] p-4 bg-[var(--surface-2)]">
            <p className="text-sm secondary">{t('Còn lại để nhận ghế', 'Time left to take the seat')}</p>
            <p className="text-4xl font-extrabold tabular-nums tracking-tight">{formatCountdown(secondsLeft)}</p>
            <p className="text-xs secondary mt-1">{t('Hết giờ, ghế sẽ chuyển cho người kế tiếp. Bạn không bị trừ điểm.', 'After that, the seat goes to the next person. You lose no points.')}</p>
          </div>
          <button
            className="btn btn-primary w-full"
            disabled={busy || booking.busy || expired}
            onClick={() => {
              setError(null)
              booking.start(entry.offeredSeatCode, 'APP_MAP')
            }}
          >
            {booking.busy ? t('Đang đặt…', 'Booking…') : t(`Nhận ghế ${entry.offeredSeatCode}`, `Take seat ${entry.offeredSeatCode}`)}
          </button>
        </>
      ) : (
        <div>
          <p className="text-sm secondary">{t('Vị trí trong hàng chờ', 'Your place in the waitlist')}</p>
          <p className="text-4xl font-extrabold tracking-tight mt-1">
            {entry.position}
            <span className="text-base secondary font-normal"> / {entry.waitingTotal}</span>
          </p>
          <p className="text-sm secondary mt-1">
            {t('Đang chờ', 'Waiting for')} {describeCriteria(entry)}{t(', từ', ', since')} {formatTime(entry.joinedAt)}{t('. Khi có ghế, bạn sẽ nhận được thông báo ngay trên trang này.', '. When a seat is ready, you will be notified on this page.')}
          </p>
          {entry.missedOffers > 0 && (
            <p className="text-sm mt-1">{t('Bạn đã bỏ lỡ một lời mời. Bỏ lỡ thêm lần nữa sẽ rời hàng chờ.', 'You missed one offer. If you miss another, you will leave the waitlist.')}</p>
          )}
        </div>
      )}
      {error && (
        <p className="text-sm text-[var(--critical)]" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-sm" onClick={leave} disabled={busy || booking.busy}>
        {offered ? t('Nhường ghế và rời hàng chờ', 'Give up the seat and leave') : t('Rời hàng chờ', 'Leave the waitlist')}
      </button>
      {booking.modal}
    </section>
  )
}

/** Shown on the map when no seat meets the current filters. */
export function JoinWaitlist({ criteria, seats, onJoined }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const suitable = seats.filter(
    (s) =>
      (!criteria.zoneCode || s.zoneCode === criteria.zoneCode) &&
      (!criteria.powerOutlet || s.hasPowerOutlet) &&
      (!criteria.seatType || s.seatType === criteria.seatType),
  )
  const free = suitable.some((s) => s.status === 'AVAILABLE' && !isOffered(s) && !s.physicalOccupied && s.deviceOnline)
  if (!suitable.length || free) return null

  const join = async () => {
    setBusy(true)
    setError(null)
    try {
      onJoined(await api.joinWaitlist(criteria))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card p-4 space-y-3" aria-label={t('Vào hàng chờ', 'Join the waitlist')}>
      <h2 className="font-semibold">{t('Hết ghế phù hợp', 'No suitable seat left')}</h2>
      <p className="text-sm secondary">
        {t('Vào hàng chờ', 'Join the waitlist')} {describeCriteria(criteria)}{t('. Khi có người trả chỗ, ghế được giữ riêng cho bạn trong ít phút.', '. When someone leaves, the seat is held for you for a few minutes.')}
      </p>
      {error && (
        <p className="text-sm text-[var(--critical)]" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary w-full" onClick={join} disabled={busy}>
        {busy ? t('Đang xử lý…', 'Working…') : t('Vào hàng chờ', 'Join the waitlist')}
      </button>
    </section>
  )
}
