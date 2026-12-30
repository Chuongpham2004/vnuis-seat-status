import { useCallback, useEffect, useMemo, useState } from 'react'
import { useToast } from '../../components/Toasts'
import { useLiveSeats } from '../../hooks/useLiveSeats'
import { api, simulator } from '../../lib/api'
import { errorMessage } from '../../lib/errors'
import { formatDateTime } from '../../lib/format'
import { seatStatusMeta } from '../../lib/seatStatus'
import { useSubscription } from '../../realtime/RealtimeContext'
import { t } from '../../lib/i18n'

const SIM_ACTIONS = [
  ['sit', ['Ngồi', 'Sit'], ['Giả lập sinh viên ngồi xuống (khoảng cách ~20-45 cm)', 'Simulate a student sitting down (distance ~20-45 cm)']],
  ['stand', ['Rời đi', 'Leave'], ['Giả lập sinh viên rời ghế', 'Simulate a student leaving the seat']],
  ['disconnect', ['Mất kết nối', 'Disconnect'], ['Ngắt TCP không gửi DISCONNECT, broker phát Last Will', 'Drop TCP without DISCONNECT, the broker publishes the Last Will']],
  ['reconnect', ['Kết nối lại', 'Reconnect'], ['Thiết bị kết nối lại, gửi ONLINE', 'The device reconnects and sends ONLINE']],
  ['release', ['Thả về tự động', 'Back to automatic'], ['Trả ghế về hành vi ngẫu nhiên', 'Return the seat to random behaviour']],
]

function SimulatorPanel({ seatCode, onSeatCode, seatCodes }) {
  const { push } = useToast()
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => {
    simulator('/status', 'GET')
      .then(setStatus)
      .catch(() => setStatus(false))
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const call = async (path, body, label) => {
    setBusy(true)
    try {
      await simulator(path, 'POST', body)
      push({ title: label, tone: 'good', timeout: 3000 })
      refresh()
    } catch (e) {
      push({ title: t('Simulator lỗi', 'Simulator error'), message: errorMessage(e), tone: 'critical' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('Điều khiển iot-simulator (demo)', 'iot-simulator control (demo)')}</h2>
        <span className={'chip ' + (status ? 'tone-good' : status === false ? 'tone-critical' : 'tone-neutral')}>
          <span className="dot" />
          {status ? `mode ${status.mode ?? '?'}` : status === false ? t('không kết nối được (cổng 8090)', 'cannot connect (port 8090)') : '…'}
        </span>
      </div>
      <p className="text-xs secondary">
        {t('Cả 60 cảm biến đều là mô phỏng. Chạy backend với profile', 'All 60 sensors are simulated. Run the backend with the')} <code>demo</code> {t('để rút ngắn thời gian chờ (walk-in 20 s, tạm vắng 10 s, giải phóng 90 s).', 'profile to shorten the timers (walk-in 20 s, away 10 s, release 90 s).')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto" value={seatCode} onChange={(e) => onSeatCode(e.target.value)} aria-label={t('Ghế giả lập', 'Simulated seat')}>
          {seatCodes.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {SIM_ACTIONS.map(([action, label, hint]) => (
          <button
            key={action}
            className="btn btn-sm"
            title={t(...hint)}
            disabled={busy || !seatCode}
            onClick={() => call(`/seats/${seatCode}/${action}`, undefined, `${seatCode}: ${t(...label)}`)}
          >
            {t(...label)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--grid)]">
        <span className="label">{t('Kịch bản:', 'Scenario:')}</span>
        <button className="btn btn-sm" disabled={busy} onClick={() => call('/scenario/rush_hour', undefined, t('Giờ cao điểm', 'Rush hour'))}>
          {t('Giờ cao điểm', 'Rush hour')}
        </button>
        <button className="btn btn-sm" disabled={busy} onClick={() => call('/scenario/mass_leave', undefined, t('Mọi người rời đi', 'Everyone leaves'))}>
          {t('Mọi người rời đi', 'Everyone leaves')}
        </button>
        <button className="btn btn-sm" disabled={busy} onClick={() => call('/scenario/reset', undefined, t('Đặt lại', 'Reset'))}>
          {t('Đặt lại', 'Reset')}
        </button>
        <span className="label ml-2">{t('Chế độ:', 'Mode:')}</span>
        <button className="btn btn-sm" disabled={busy} onClick={() => call('/mode', { mode: 'ambient' }, t('Chế độ tự động', 'Automatic mode'))}>
          {t('Tự động', 'Automatic')}
        </button>
        <button className="btn btn-sm" disabled={busy} onClick={() => call('/mode', { mode: 'manual' }, t('Chế độ thủ công', 'Manual mode'))}>
          {t('Thủ công', 'Manual')}
        </button>
      </div>
    </section>
  )
}

export default function AdminDevices() {
  const { push } = useToast()
  const { seatsByCode } = useLiveSeats()
  const [devices, setDevices] = useState([])
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('all')
  const [simSeat, setSimSeat] = useState('A-02')

  useEffect(() => {
    api
      .devices()
      .then(setDevices)
      .catch((e) => setError(errorMessage(e)))
  }, [])

  useSubscription('/topic/devices', (d) =>
    setDevices((list) => list.map((x) => (x.deviceId === d.deviceId ? { ...x, ...d } : x))),
  )

  const release = async (seatCode) => {
    if (!window.confirm(t(`Giải phóng ghế ${seatCode}?`, `Release seat ${seatCode}?`))) return
    try {
      await api.forceRelease(seatCode)
      push({ title: t(`Đã giải phóng ${seatCode}`, `Released ${seatCode}`), tone: 'good' })
    } catch (e) {
      push({ title: t('Không giải phóng được', 'Could not release the seat'), message: errorMessage(e), tone: 'critical' })
    }
  }

  const simCodes = useMemo(() => devices.map((d) => d.seatCode), [devices])
  const shown = devices.filter((d) => filter !== 'offline' || !d.online)
  const onlineCount = devices.filter((d) => d.online).length

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t('Thiết bị IoT', 'IoT devices')}</h1>
        <p className="secondary text-sm">
          {onlineCount}/{devices.length} {t('cảm biến đang hoạt động. Trạng thái cập nhật trực tiếp qua Last Will (MQTT)', 'sensors online. Status updates live through the MQTT Last Will')}
        </p>
      </div>

      <SimulatorPanel seatCode={simSeat} onSeatCode={setSimSeat} seatCodes={simCodes} />

      <div className="flex gap-2" role="group" aria-label={t('Lọc thiết bị', 'Filter devices')}>
        {[
          ['all', t('Tất cả', 'All')],
          ['offline', t('Đang offline', 'Offline only')],
        ].map(([key, label]) => (
          <button key={key} className="btn btn-sm" aria-pressed={filter === key} style={filter === key ? { background: 'var(--seq-100)' } : undefined} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-[var(--critical)]">{error}</p>}

      <section className="card overflow-x-auto">
        <table className="data">
          <thead>
            <tr>
              <th>{t('Thiết bị', 'Device')}</th>
              <th>{t('Ghế', 'Seat')}</th>
              <th>{t('Kết nối', 'Connection')}</th>
              <th>{t('Trạng thái ghế', 'Seat status')}</th>
              <th>{t('Khoảng cách', 'Distance')}</th>
              <th>{t('Heartbeat cuối', 'Last heartbeat')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => {
              const seat = seatsByCode[d.seatCode]
              const meta = seatStatusMeta(seat?.status)
              return (
                <tr key={d.deviceId}>
                  <td>
                    <span className="font-mono">{d.deviceId}</span>
                  </td>
                  <td className="font-semibold">{d.seatCode}</td>
                  <td>
                    <span className={'chip ' + (d.online ? 'tone-good' : 'tone-critical')}>
                      <span className="dot" />
                      {d.online ? 'Online' : 'Offline'}
                    </span>
                  </td>
                  <td>
                    <span className="flex items-center gap-1.5">
                      <span className={'swatch ' + meta.className} />
                      {meta.icon} {meta.label}
                    </span>
                  </td>
                  <td>{seat?.lastDistanceCm != null ? `${seat.lastDistanceCm.toFixed(1)} cm` : '—'}</td>
                  <td>{formatDateTime(d.lastHeartbeat)}</td>
                  <td className="whitespace-nowrap">
                    <button className="btn btn-sm mr-1" onClick={() => setSimSeat(d.seatCode)}>
                      {t('Điều khiển', 'Control')}
                    </button>
                    {seat && seat.status !== 'AVAILABLE' && (
                      <button className="btn btn-sm btn-danger" onClick={() => release(d.seatCode)}>
                        {t('Giải phóng', 'Release')}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </div>
  )
}
