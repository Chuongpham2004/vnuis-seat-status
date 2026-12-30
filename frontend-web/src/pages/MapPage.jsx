import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import Recommendations from '../components/Recommendations'
import ReservationCard from '../components/ReservationCard'
import SeatDetail from '../components/SeatDetail'
import SeatTile from '../components/SeatTile'
import StatusLegend from '../components/StatusLegend'
import { JoinWaitlist, WaitlistEntryCard } from '../components/WaitlistCard'
import ZoneBar from '../components/ZoneBar'
import { useActiveReservation } from '../hooks/useActiveReservation'
import { useLiveSeats } from '../hooks/useLiveSeats'
import { useWaitlist } from '../hooks/useWaitlist'
import { errorMessage } from '../lib/errors'
import { formatPercent } from '../lib/format'
import { zoneName } from '../lib/seatStatus'
import { filterSeats, isOffered, seatGrid } from '../lib/seats'
import { t } from '../lib/i18n'

function Toggle({ checked, onChange, children }) {
  return (
    <label className={'chip cursor-pointer select-none ' + (checked ? 'chip-on' : '')}>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

/** Directory sign for one zone; pressing it focuses the plan on that room. */
function ZoneSign({ zone, active, onToggle }) {
  return (
    <button type="button" className="sign" aria-pressed={active} onClick={onToggle}>
      <span className="sign-letter" aria-hidden>
        {zone.code}
      </span>
      <span className="hidden lg:block font-semibold leading-snug">{zoneName(zone).replace(/^(Khu|Zone) \w+ - /, '')}</span>
      <span className="sign-sub">
        <span className="text-base font-bold text-[var(--sign-ink)] tabular-nums">{zone.available}</span>
        <span className="lg:hidden"> {t('trống', 'free')}</span>
        <span className="hidden lg:inline">
          {' '}
          {t('chỗ trống trên', 'free of')} {zone.totalSeats}{t(', tầng', ', floor')} {zone.floorNumber}
        </span>
      </span>
    </button>
  )
}

function Room({ zone, seats, filters, selectedCode, mySeatCode, onSelect, since }) {
  const grid = seatGrid(seats)
  const matching = new Set(filterSeats(seats, filters).map((s) => s.seatCode))
  return (
    <section className="room p-4 sm:p-5" aria-labelledby={`zone-${zone.code}`}>
      <span className="room-door" aria-hidden />
      <div className="flex items-center gap-3 mb-3">
        <span className="room-tag" aria-hidden>
          {zone.code}
        </span>
        <div className="min-w-0">
          <h2 id={`zone-${zone.code}`} className="font-semibold">
            {zoneName(zone)}
          </h2>
          <p className="text-xs secondary">
            {zone.available} {t('chỗ trống, đang dùng', 'free, in use:')} {formatPercent(zone.occupancyRate)}
            {zone.offlineDevices > 0 && t(`, ${zone.offlineDevices} cảm biến mất kết nối`, `, sensors offline: ${zone.offlineDevices}`)}
          </p>
        </div>
      </div>
      <ZoneBar zone={zone} height={6} />
      <div
        className="grid gap-2.5 mt-4"
        style={{ gridTemplateColumns: `repeat(${grid.columns || 1}, minmax(0, 84px))` }}
      >
        {grid.cells.map((seat) => (
          <div key={seat.seatCode} style={{ gridColumn: seat.coordX + 1, gridRow: seat.coordY + 1 }}>
            <SeatTile
              seat={seat}
              since={since}
              selected={seat.seatCode === selectedCode}
              mine={seat.seatCode === mySeatCode}
              dimmed={!matching.has(seat.seatCode)}
              onSelect={onSelect}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

export default function MapPage() {
  const { user, isAdmin } = useAuth()
  const { zones, seats, seatsByCode, loading, error } = useLiveSeats()
  const { reservation, setReservation, reload } = useActiveReservation()
  const { entry: waiting, setEntry: setWaiting, reload: reloadWaiting } = useWaitlist()
  const [searchParams] = useSearchParams()
  // ?seat=A-05 reopens a seat, e.g. after the face enrolment that interrupted its booking
  const [selectedCode, setSelectedCode] = useState(() => searchParams.get('seat'))
  const [zoneFilter, setZoneFilter] = useState('')
  const [filters, setFilters] = useState({ quiet: false, power: false, type: '', onlyAvailable: false })
  const [since] = useState(() => Date.now())

  const counts = useMemo(() => {
    const c = {}
    for (const s of seats) {
      const key = isOffered(s) ? 'OFFERED' : s.status
      c[key] = (c[key] || 0) + 1
    }
    return c
  }, [seats])

  useEffect(() => {
    if (!selectedCode) return undefined
    const onKey = (e) => e.key === 'Escape' && setSelectedCode(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedCode])

  const selected = selectedCode ? seatsByCode[selectedCode] : null
  const mySeatCode = reservation?.seatCode
  const floors = useMemo(() => {
    const byFloor = new Map()
    for (const z of zones) {
      if (zoneFilter && z.code !== zoneFilter) continue
      if (!byFloor.has(z.floorNumber)) byFloor.set(z.floorNumber, [])
      byFloor.get(z.floorNumber).push(z)
    }
    return [...byFloor.entries()].sort((a, b) => a[0] - b[0])
  }, [zones, zoneFilter])

  if (loading) return <p className="muted">{t('Đang tải sơ đồ…', 'Loading the map…')}</p>
  if (error && !seats.length) {
    return (
      <div className="card p-6 max-w-lg">
        <p className="font-semibold">{t('Chưa tải được sơ đồ ghế', 'Could not load the seat map')}</p>
        <p className="secondary text-sm mt-1">{errorMessage(error)} {t('Kiểm tra backend-core đang chạy ở cổng 8080.', 'Check that backend-core is running on port 8080.')}</p>
      </div>
    )
  }

  const totalAvailable = zones.reduce((n, z) => n + z.available, 0)
  const pick = (s) => setSelectedCode((c) => (c === s.seatCode ? null : s.seatCode))

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)] gap-6 items-start">
      <aside className="space-y-5 lg:sticky lg:top-20">
        <div>
          <h1 className="page-title">{t('Ngồi đâu bây giờ?', 'Where to sit?')}</h1>
          <p className="secondary text-sm mt-1">
            {totalAvailable} {t('trên', 'of')} {seats.length} {t('chỗ đang trống. Cảm biến dưới mỗi ghế cập nhật sơ đồ theo thời gian thực.', 'seats are free. A sensor under each seat updates the map in real time.')}
          </p>
        </div>

        <nav className="grid grid-cols-3 lg:grid-cols-1 gap-2" aria-label={t('Các khu', 'Zones')}>
          {zones.map((z) => (
            <ZoneSign
              key={z.code}
              zone={z}
              active={zoneFilter === z.code}
              onToggle={() => setZoneFilter((f) => (f === z.code ? '' : z.code))}
            />
          ))}
        </nav>

        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Bộ lọc', 'Filters')}>
          <Toggle checked={filters.onlyAvailable} onChange={(v) => setFilters((f) => ({ ...f, onlyAvailable: v }))}>
            {t('Chỉ ghế trống', 'Free seats only')}
          </Toggle>
          <Toggle checked={filters.power} onChange={(v) => setFilters((f) => ({ ...f, power: v }))}>
            {t('Có ổ điện', 'Power outlet')}
          </Toggle>
          <Toggle
            checked={filters.type === 'GROUP_TABLE'}
            onChange={(v) => setFilters((f) => ({ ...f, type: v ? 'GROUP_TABLE' : '' }))}
          >
            {t('Bàn nhóm', 'Group table')}
          </Toggle>
        </div>

        {reservation && !isAdmin && (
          <ReservationCard
            reservation={reservation}
            seat={seatsByCode[reservation.seatCode]}
            onChange={(r) => (r && (r.status === 'PENDING' || r.status === 'ACTIVE') ? setReservation(r) : reload())}
          />
        )}
        {waiting && !reservation && (
          <WaitlistEntryCard
            entry={waiting}
            onChange={reloadWaiting}
            onBooked={(r) => {
              setReservation(r)
              setWaiting(null)
            }}
          />
        )}
        {!isAdmin && user?.canBook && !reservation && !waiting && (
          <JoinWaitlist
            criteria={{
              zoneCode: zoneFilter || undefined,
              powerOutlet: filters.power || undefined,
              seatType: filters.type || undefined,
            }}
            seats={seats}
            onJoined={setWaiting}
          />
        )}
        {!isAdmin && user && !reservation && (
          <Recommendations filters={filters} zone={zoneFilter} onPick={(s) => setSelectedCode(s.seatCode)} />
        )}
        {!user && (
          <p className="text-sm secondary">
            <Link to="/login" className="font-semibold text-[var(--ink-primary)] underline underline-offset-4">
              {t('Đăng nhập', 'Sign in')}
            </Link>{' '}
            {t('để giữ chỗ trước và nhờ trợ lý tìm ghế.', 'to book ahead and let the assistant find you a seat.')}
          </p>
        )}
      </aside>

      <section className="plan p-3 sm:p-6 space-y-6 min-w-0" aria-label={t('Sơ đồ mặt bằng', 'Floor plan')}>
        {floors.map(([floor, floorZones]) => (
          <div key={floor} className="space-y-3">
            <h2 className="text-sm font-semibold secondary">{t('Tầng', 'Floor')} {floor}</h2>
            <div className="grid gap-6 xl:grid-cols-2">
              {floorZones.map((zone) => (
                <Room
                  key={zone.code}
                  zone={zone}
                  seats={seats.filter((s) => s.zoneCode === zone.code)}
                  filters={filters}
                  selectedCode={selectedCode}
                  mySeatCode={mySeatCode}
                  onSelect={pick}
                  since={since}
                />
              ))}
            </div>
          </div>
        ))}
        <div className="pt-2 border-t border-[var(--grid)]">
          <StatusLegend counts={counts} />
        </div>
      </section>

      {selected && (
        <>
          <div className="fixed inset-0 z-30 bg-[var(--ink-primary)]/20 lg:hidden" onClick={() => setSelectedCode(null)} />
          <div className="drawer">
            <SeatDetail
              seat={selected}
              activeReservation={reservation}
              invited={waiting?.offeredSeatCode === selected.seatCode}
              onBooked={(r) => {
                setReservation(r)
                setWaiting(null) // any booking ends the wait
              }}
              onClose={() => setSelectedCode(null)}
            />
          </div>
        </>
      )}
    </div>
  )
}
