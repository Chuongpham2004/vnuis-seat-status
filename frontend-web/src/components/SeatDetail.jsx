import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import { SEAT_TYPE, seatMeta } from '../lib/seatStatus'
import { isOffered } from '../lib/seats'
import { useFaceBooking } from '../hooks/useFaceBooking'
import { useToast } from './Toasts'
import { t } from '../lib/i18n'

/** Side panel for the selected seat. `invited`: the seat is on offer to this student. */
export default function SeatDetail({ seat, activeReservation, invited = false, onBooked, onClose }) {
  const { user, isAdmin, refreshUser } = useAuth()
  const { push } = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const meta = seatMeta(seat)

  const booking = useFaceBooking({
    onBooked: (r) => {
      push({ title: t(`Đã giữ ghế ${seat.seatCode}`, `Booked seat ${seat.seatCode}`), message: t('Hãy đến check-in trước khi hết giờ.', 'Please check in before the time runs out.'), tone: 'good' })
      onBooked?.(r)
    },
    onError: (e) => {
      setError(errorMessage(e))
      if (e.code === 'USER_BANNED' || e.code === 'INSUFFICIENT_CREDIT') refreshUser().catch(() => {})
    },
  })

  const book = () => {
    setError(null)
    booking.start(seat.seatCode, 'APP_MAP')
  }

  const forceRelease = async () => {
    if (!window.confirm(t(`Giải phóng ghế ${seat.seatCode}? Lượt đặt/sử dụng hiện tại sẽ bị kết thúc.`, `Release seat ${seat.seatCode}? The current booking or session will end.`))) return
    setBusy(true)
    setError(null)
    try {
      await api.forceRelease(seat.seatCode)
      push({ title: t(`Đã giải phóng ghế ${seat.seatCode}`, `Released seat ${seat.seatCode}`), tone: 'good' })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  let action = null
  if (!user) {
    action = (
      <Link to="/login" className="btn btn-primary w-full">
        {t('Đăng nhập để đặt ghế', 'Sign in to book')}
      </Link>
    )
  } else if (isAdmin) {
    action =
      seat.status !== 'AVAILABLE' ? (
        <button className="btn btn-danger w-full" onClick={forceRelease} disabled={busy}>
          {t('Giải phóng ghế (thủ thư)', 'Release seat (librarian)')}
        </button>
      ) : null
  } else if (activeReservation) {
    action =
      activeReservation.seatCode === seat.seatCode ? (
        <p className="text-sm secondary">{t('Đây là ghế bạn đang giữ.', 'This is the seat you hold.')}</p>
      ) : (
        <p className="text-sm secondary">
          {t('Bạn đang giữ ghế', 'You already hold seat')} <strong>{activeReservation.seatCode}</strong>{t('. Mỗi sinh viên chỉ giữ một ghế một lúc.', '. Each student can hold one seat at a time.')}
        </p>
      )
  } else if (!user.canBook) {
    action = (
      <p className="text-sm text-[var(--critical)]">
        {t('Tài khoản chưa thể đặt chỗ (điểm uy tín', 'This account cannot book (credit score')} {user.creditScore}
        {user.bannedUntil ? t(`, bị khoá đến ${formatDateTime(user.bannedUntil)}`, `, suspended until ${formatDateTime(user.bannedUntil)}`) : ''}).
      </p>
    )
  } else if (isOffered(seat) && !invited) {
    action = <p className="text-sm secondary">{t('Ghế đang được giữ cho một sinh viên trong hàng chờ.', 'This seat is being held for a student on the waitlist.')}</p>
  } else if (seat.status === 'AVAILABLE') {
    action = (
      <button className="btn btn-primary w-full" onClick={book} disabled={busy || booking.busy}>
        {booking.busy ? t('Đang đặt…', 'Booking…') : t(`Đặt ghế ${seat.seatCode}`, `Book seat ${seat.seatCode}`)}
      </button>
    )
  } else {
    action = <p className="text-sm secondary">{t('Ghế đang không trống.', 'This seat is not free.')}</p>
  }

  return (
    <section className="p-5 space-y-5" aria-label={t(`Chi tiết ghế ${seat.seatCode}`, `Details of seat ${seat.seatCode}`)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm secondary">{seat.quietZone ? t('Khu yên tĩnh', 'Quiet zone') : t(`Khu ${seat.zoneCode}`, `Zone ${seat.zoneCode}`)}</p>
          <p className="text-5xl font-extrabold tracking-tight leading-none mt-1">{seat.seatCode}</p>
        </div>
        <button className="btn btn-sm" onClick={onClose} aria-label={t('Đóng chi tiết ghế', 'Close seat details')}>
          {t('Đóng', 'Close')}
        </button>
      </div>
      <p className="flex items-center gap-2">
        <span className={'swatch ' + meta.className} />
        <span className="font-semibold">
          {meta.icon} {meta.label}
        </span>
        {!seat.deviceOnline && <span className="text-sm secondary">{t('(cảm biến mất kết nối)', '(sensor offline)')}</span>}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm border-y border-[var(--grid)] py-4">
        <dt className="secondary">{t('Loại', 'Type')}</dt>
        <dd>{SEAT_TYPE[seat.seatType] || seat.seatType}</dd>
        <dt className="secondary">{t('Ổ điện', 'Power outlet')}</dt>
        <dd>{seat.hasPowerOutlet ? t('Có', 'Yes') : t('Không', 'No')}</dd>
        <dt className="secondary">{t('Cảm biến', 'Sensor')}</dt>
        <dd>
          {t('Mô phỏng,', 'Simulated,')} {seat.deviceOnline ? t('đang hoạt động', 'online') : t('mất kết nối', 'offline')}
        </dd>
        {seat.lastDistanceCm != null && (
          <>
            <dt className="secondary">{t('Khoảng cách đo', 'Measured distance')}</dt>
            <dd className="tabular-nums">{seat.lastDistanceCm.toFixed(1)} cm</dd>
          </>
        )}
        <dt className="secondary">{t('Cập nhật', 'Updated')}</dt>
        <dd>{formatDateTime(seat.updatedAt)}</dd>
      </dl>
      {error && (
        <p className="text-sm text-[var(--critical)]" role="alert">
          {error}
        </p>
      )}
      {action}
      {booking.modal}
    </section>
  )
}
