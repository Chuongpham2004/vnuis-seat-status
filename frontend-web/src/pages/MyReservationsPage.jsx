import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import ReservationCard from '../components/ReservationCard'
import { WaitlistEntryCard } from '../components/WaitlistCard'
import { useActiveReservation } from '../hooks/useActiveReservation'
import { useWaitlist } from '../hooks/useWaitlist'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatDateTime, formatDuration } from '../lib/format'
import { BOOKING_SOURCE, RESERVATION_STATUS } from '../lib/seatStatus'
import { useSubscription } from '../realtime/RealtimeContext'
import { t } from '../lib/i18n'

function CreditMeter({ score }) {
  // Meter: the fill carries severity, the track is a lighter step of the same ramp.
  const tone = score >= 80 ? 'var(--good)' : score >= 60 ? 'var(--warning)' : 'var(--critical)'
  return (
    <div className="h-2.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden" role="img" aria-label={`${score}/100`}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, score))}%`, background: tone }} />
    </div>
  )
}

export default function MyReservationsPage() {
  const { user } = useAuth()
  const { reservation, setReservation, reload, loading } = useActiveReservation()
  const { entry: waiting, reload: reloadWaiting } = useWaitlist()
  const [liveSeat, setSeat] = useState(null)
  const [history, setHistory] = useState([])
  const [error, setError] = useState(null)

  const loadHistory = useCallback(() => {
    api
      .myReservations(30)
      .then(setHistory)
      .catch((e) => setError(errorMessage(e)))
  }, [])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  // Live seat state (presence / AWAY) for the reserved seat.
  useEffect(() => {
    if (!reservation?.seatCode) return
    api.seat(reservation.seatCode).then(setSeat).catch(() => {})
  }, [reservation?.seatCode])

  // Only trust the cached seat while it belongs to the current reservation.
  const seat = liveSeat && liveSeat.seatCode === reservation?.seatCode ? liveSeat : null

  useSubscription(
    '/topic/seats',
    (s) => {
      if (s?.seatCode === reservation?.seatCode) setSeat(s)
    },
    Boolean(reservation),
  )
  useSubscription('/user/queue/notifications', () => loadHistory())

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('Chỗ của tôi', 'My seat')}</h1>

      <div className="grid md:grid-cols-[1fr_300px] gap-4 items-start">
        <div>
          {loading ? (
            <p className="muted">{t('Đang tải…', 'Loading…')}</p>
          ) : reservation ? (
            <ReservationCard
              reservation={reservation}
              seat={seat}
              onChange={(r) => {
                if (r && (r.status === 'PENDING' || r.status === 'ACTIVE')) setReservation(r)
                else reload()
                loadHistory()
              }}
            />
          ) : waiting ? (
            <WaitlistEntryCard
              entry={waiting}
              onChange={reloadWaiting}
              onBooked={(r) => {
                setReservation(r)
                reloadWaiting()
                loadHistory()
              }}
            />
          ) : (
            <div className="card p-5 space-y-2">
              <p className="font-semibold">{t('Bạn chưa giữ chỗ nào.', 'You have no seat booked.')}</p>
              <p className="text-sm secondary">
                {t('Chọn ghế trên', 'Pick a seat on the')}{' '}
                <Link to="/" className="text-[var(--accent)] font-semibold">
                  {t('bản đồ', 'map')}
                </Link>{' '}
                {t('hoặc nhờ', 'or ask the')}{' '}
                <Link to="/assistant" className="text-[var(--accent)] font-semibold">
                  {t('trợ lý AI', 'AI assistant')}
                </Link>{' '}
                {t('tìm giúp.', 'to find one.')}
              </p>
            </div>
          )}
        </div>

        <section className="card p-5 space-y-3">
          <p className="label">{t('Điểm uy tín', 'Credit score')}</p>
          <p className="text-3xl font-bold">
            {user.creditScore}
            <span className="text-base secondary font-normal">/100</span>
          </p>
          <CreditMeter score={user.creditScore} />
          <ul className="text-xs secondary space-y-1">
            <li>{t('+2 khi check-in đúng hạn và trả chỗ', '+2 for checking in on time and checking out')}</li>
            <li>{t('−10 khi đặt mà không đến', '−10 for a no-show')}</li>
            <li>{t('Dưới 60 điểm: tạm khoá đặt chỗ 3 ngày', 'Below 60 points: booking suspended for 3 days')}</li>
          </ul>
          {!user.canBook && (
            <p className="text-sm text-[var(--critical)]">
              {t('Đang bị khoá đặt chỗ', 'Booking is suspended')}{user.bannedUntil ? t(` đến ${formatDateTime(user.bannedUntil)}`, ` until ${formatDateTime(user.bannedUntil)}`) : ''}.
            </p>
          )}
          <p className="text-sm border-t border-[var(--grid)] pt-3">
            {t('Khuôn mặt:', 'Face data:')} {user.faceEnrolled ? t('đã đăng ký', 'enrolled') : t('chưa đăng ký', 'not enrolled')} ·{' '}
            <Link to="/face/enroll" className="text-[var(--accent)] font-semibold">
              {t('Quản lý', 'Manage')}
            </Link>
          </p>
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="font-semibold p-4 pb-2">{t('Lịch sử đặt chỗ', 'Booking history')}</h2>
        {error && <p className="px-4 text-sm text-[var(--critical)]">{error}</p>}
        {history.length === 0 ? (
          <p className="px-4 pb-4 text-sm secondary">{t('Chưa có lượt đặt nào.', 'No bookings yet.')}</p>
        ) : (
          <table className="data">
            <thead>
              <tr>
                <th>{t('Ghế', 'Seat')}</th>
                <th>{t('Nguồn', 'Source')}</th>
                <th>{t('Đặt lúc', 'Booked at')}</th>
                <th>{t('Thời gian ngồi', 'Time seated')}</th>
                <th>{t('Kết quả', 'Result')}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => {
                const meta = RESERVATION_STATUS[r.status] || { label: r.status, tone: 'neutral' }
                return (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.seatCode}</td>
                    <td>{BOOKING_SOURCE[r.bookingSource] || r.bookingSource}</td>
                    <td>{formatDateTime(r.reservedAt)}</td>
                    <td>{r.checkInAt ? formatDuration(r.checkInAt, r.checkOutAt) : '—'}</td>
                    <td>
                      <span className={'chip tone-' + meta.tone}>
                        <span className="dot" />
                        {meta.label}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
