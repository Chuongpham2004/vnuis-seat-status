import { useEffect, useState } from 'react'
import Legend from '../components/charts/Legend'
import LineChart from '../components/charts/LineChart'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatDay, formatTime, hourOf } from '../lib/format'
import { zoneColor } from '../lib/seatStatus'
import { t } from '../lib/i18n'

const LEVEL = {
  LOW: [['Vắng', 'Quiet'], 'tone-good'],
  MEDIUM: [['Vừa phải', 'Moderate'], 'tone-warning'],
  HIGH: [['Đông', 'Busy'], 'tone-critical'],
}

const ZONE_NAMES = { get A() { return t('Khu A (yên tĩnh)', 'Zone A (quiet)') }, get B() { return t('Khu B (chung)', 'Zone B (shared)') }, get C() { return t('Khu C (nhóm)', 'Zone C (group)') } }

function toSeries(forecast) {
  return {
    key: forecast.zoneCode,
    label: t(`Khu ${forecast.zoneCode}`, `Zone ${forecast.zoneCode}`),
    color: zoneColor(forecast.zoneCode),
    points: forecast.points.map((p) => ({ t: new Date(p.time), v: p.predictedRate, lo: p.lower, hi: p.upper })),
  }
}

/** Best upcoming hour (lowest predicted occupancy) inside the library's opening hours. */
function quietestHour(points) {
  const open = points.filter((p) => p.hour >= 7 && p.hour < 22)
  const list = open.length ? open : points
  return list.reduce((best, p) => (best == null || p.predictedRate < best.predictedRate ? p : best), null)
}

export default function ForecastPage() {
  const [zone, setZone] = useState('')
  const [hours, setHours] = useState(24)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loadedKey, setLoadedKey] = useState(null)
  const requestKey = `${zone}|${hours}`
  const loading = loadedKey !== requestKey
  const [showTable, setShowTable] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .forecast(zone || undefined, hours)
      .then((res) => {
        if (cancelled) return
        setData(res.zones ? res.zones : [res])
        setError(null)
      })
      .catch((e) => !cancelled && setError(e))
      .finally(() => !cancelled && setLoadedKey(`${zone}|${hours}`))
    return () => {
      cancelled = true
    }
  }, [zone, hours])

  const series = (data || []).map(toSeries)
  const formatX = (t, long) => (long ? `${formatDay(t.toISOString())} ${formatTime(t.toISOString())}` : `${hourOf(t.toISOString())}h`)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t('Dự báo mức độ đông đúc', 'Occupancy forecast')}</h1>
        <p className="secondary text-sm">
          {t('Mô hình LightGBM dự báo tỷ lệ ghế có người theo giờ, dựa trên lịch sử, giờ trong ngày, cuối tuần và mùa thi.', 'A LightGBM model forecasts the share of occupied seats per hour from history, time of day, weekends and exam periods.')}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Bộ lọc dự báo', 'Forecast filters')}>
        <select className="input w-auto" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          <option value={12}>{t('12 giờ tới', 'Next 12 hours')}</option>
          <option value={24}>{t('24 giờ tới', 'Next 24 hours')}</option>
          <option value={48}>{t('48 giờ tới', 'Next 48 hours')}</option>
          <option value={168}>{t('7 ngày tới', 'Next 7 days')}</option>
        </select>
        <select className="input w-auto" value={zone} onChange={(e) => setZone(e.target.value)}>
          <option value="">{t('So sánh cả 3 khu', 'Compare all 3 zones')}</option>
          {Object.entries(ZONE_NAMES).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <button className="btn btn-sm" onClick={() => setShowTable((v) => !v)}>
          {showTable ? t('Ẩn bảng số liệu', 'Hide data table') : t('Xem bảng số liệu', 'Show data table')}
        </button>
      </div>

      {error ? (
        <div className="card p-5">
          <p className="font-semibold">{t('Không tải được dự báo', 'Could not load the forecast')}</p>
          <p className="text-sm secondary">{errorMessage(error)}</p>
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-3 gap-3">
            {(data || []).map((f) => {
              const best = quietestHour(f.points)
              const now = f.points[0]
              const [lvl, tone] = LEVEL[now?.level] || [['—', '—'], 'tone-neutral']
              return (
                <div key={f.zoneCode} className="card p-4" style={{ opacity: loading ? 0.6 : 1 }}>
                  <p className="flex items-center gap-2 label">
                    <span className="line-key" style={{ background: zoneColor(f.zoneCode), width: 16 }} />
                    {ZONE_NAMES[f.zoneCode] || t(`Khu ${f.zoneCode}`, `Zone ${f.zoneCode}`)}
                  </p>
                  <p className="text-3xl font-bold mt-1">{now ? `${now.predictedPercent}%` : '—'}</p>
                  <p className="text-sm secondary flex items-center gap-2">
                    {t('giờ tới', 'next hour')}
                    <span className={'chip ' + tone}>
                      <span className="dot" />
                      {t(...lvl)}
                    </span>
                  </p>
                  {best && (
                    <p className="text-xs secondary mt-2">
                      {t('Vắng nhất:', 'Quietest:')} <strong>{formatX(new Date(best.time), true)}</strong> (~{best.predictedPercent}%)
                    </p>
                  )}
                </div>
              )
            })}
          </div>

          <section className="card p-4 space-y-3" style={{ opacity: loading ? 0.6 : 1 }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{t('Tỷ lệ chỗ có người dự kiến', 'Predicted share of occupied seats')}</h2>
              {series.length > 1 && <Legend items={series} />}
            </div>
            {series.length === 1 && (
              <p className="text-xs muted">{t('Dải mờ: khoảng sai số ± RMSE của mô hình (', 'Shaded band: model error of ± RMSE (')}{data[0].rmse}).</p>
            )}
            <LineChart
              series={series}
              showBand={series.length === 1}
              formatX={formatX}
              ariaLabel={t('Biểu đồ dự báo tỷ lệ chỗ có người theo giờ', 'Chart of predicted seat occupancy by hour')}
            />
            {data?.[0] && (
              <p className="text-xs muted">
                {t('Mô hình', 'Model')} {data[0].model}{t(', bộ nhớ đệm', ', cache')} {data[0].cache?.hit ? t('trúng', 'hit') : t('trượt', 'miss')}
              </p>
            )}
          </section>

          {showTable && data && (
            <section className="card overflow-x-auto">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t('Thời điểm', 'Time')}</th>
                    {data.map((f) => (
                      <th key={f.zoneCode}>{t('Khu', 'Zone')} {f.zoneCode}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data[0].points.map((p, i) => (
                    <tr key={p.time}>
                      <td>{formatX(new Date(p.time), true)}</td>
                      {data.map((f) => (
                        <td key={f.zoneCode}>
                          {f.points[i]?.predictedPercent}% ({Math.round((f.points[i]?.lower ?? 0) * 100)}–
                          {Math.round((f.points[i]?.upper ?? 0) * 100)}%)
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  )
}
