import { useEffect, useState } from 'react'
import { useCountdown } from '../hooks/useCountdown'
import { useFaceBooking } from '../hooks/useFaceBooking'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatCountdown, formatTime } from '../lib/format'
import { describeCriteria, isOffered } from '../lib/seats'
import { useToast } from './Toasts'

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
      push({ title: `Đã giữ ghế ${r.seatCode}`, message: 'Hãy đến check-in trước khi hết giờ.', tone: 'good' })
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
    <section className="card p-5 space-y-3 border-l-4" style={{ borderLeftColor: 'var(--brass)' }} aria-label="Hàng chờ">
      {offered ? (
        <>
          <div>
            <p className="text-sm secondary">Đến lượt bạn! Ghế đang được giữ riêng</p>
            <p className="text-4xl font-extrabold tracking-tight mt-1">{entry.offeredSeatCode}</p>
          </div>
          <div className="rounded-[var(--radius-md)] p-4 bg-[var(--surface-2)]">
            <p className="text-sm secondary">Còn lại để nhận ghế</p>
            <p className="text-4xl font-extrabold tabular-nums tracking-tight">{formatCountdown(secondsLeft)}</p>
            <p className="text-xs secondary mt-1">Hết giờ, ghế sẽ chuyển cho người kế tiếp. Bạn không bị trừ điểm.</p>
          </div>
          <button
            className="btn btn-primary w-full"
            disabled={busy || booking.busy || expired}
            onClick={() => {
              setError(null)
              booking.start(entry.offeredSeatCode, 'APP_MAP')
            }}
          >
            {booking.busy ? 'Đang đặt…' : `Nhận ghế ${entry.offeredSeatCode}`}
          </button>
        </>
      ) : (
        <div>
          <p className="text-sm secondary">Vị trí trong hàng chờ</p>
          <p className="text-4xl font-extrabold tracking-tight mt-1">
            {entry.position}
            <span className="text-base secondary font-normal"> / {entry.waitingTotal}</span>
          </p>
          <p className="text-sm secondary mt-1">
            Đang chờ {describeCriteria(entry)}, từ {formatTime(entry.joinedAt)}. Khi có ghế, bạn sẽ nhận được thông báo
            ngay trên trang này.
          </p>
          {entry.missedOffers > 0 && (
            <p className="text-sm mt-1">Bạn đã bỏ lỡ một lời mời. Bỏ lỡ thêm lần nữa sẽ rời hàng chờ.</p>
          )}
        </div>
      )}
      {error && (
        <p className="text-sm text-[var(--critical)]" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-sm" onClick={leave} disabled={busy || booking.busy}>
        {offered ? 'Nhường ghế và rời hàng chờ' : 'Rời hàng chờ'}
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
    <section className="card p-4 space-y-3" aria-label="Vào hàng chờ">
      <h2 className="font-semibold">Hết ghế phù hợp</h2>
      <p className="text-sm secondary">
        Vào hàng chờ {describeCriteria(criteria)}. Khi có người trả chỗ, ghế được giữ riêng cho bạn trong ít phút.
      </p>
      {error && (
        <p className="text-sm text-[var(--critical)]" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary w-full" onClick={join} disabled={busy}>
        {busy ? 'Đang xử lý…' : 'Vào hàng chờ'}
      </button>
    </section>
  )
}
