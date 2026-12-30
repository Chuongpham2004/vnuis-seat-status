import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../components/Toasts'
import { api } from '../../lib/api'
import { errorMessage } from '../../lib/errors'
import { formatDateTime } from '../../lib/format'
import { getLocale, t } from '../../lib/i18n'

const METRICS = [
  ['mae', 'MAE', ['Sai số tuyệt đối trung bình (tỷ lệ 0..1), càng thấp càng tốt', 'Mean absolute error (0..1 rate), lower is better'], (v) => v?.toFixed(4)],
  ['rmse', 'RMSE', ['Căn bậc hai sai số bình phương, càng thấp càng tốt', 'Root mean squared error, lower is better'], (v) => v?.toFixed(4)],
  ['mape', 'MAPE', ['Sai số phần trăm (giờ mở cửa), càng thấp càng tốt', 'Percentage error (opening hours), lower is better'], (v) => (v == null ? '—' : `${v.toFixed(2)}%`)],
  ['r2', 'R²', ['Hệ số xác định, càng gần 1 càng tốt', 'Coefficient of determination, closer to 1 is better'], (v) => v?.toFixed(4)],
]

const FEATURE_LABELS = {
  get hour_sin() { return t('Giờ trong ngày (sin)', 'Hour of day (sin)') },
  get hour_cos() { return t('Giờ trong ngày (cos)', 'Hour of day (cos)') },
  get dow_sin() { return t('Thứ trong tuần (sin)', 'Day of week (sin)') },
  get dow_cos() { return t('Thứ trong tuần (cos)', 'Day of week (cos)') },
  get is_weekend() { return t('Cuối tuần', 'Weekend') },
  get is_exam_period() { return t('Mùa thi', 'Exam period') },
  get zone_A() { return t('Khu A', 'Zone A') },
  get zone_B() { return t('Khu B', 'Zone B') },
  get zone_C() { return t('Khu C', 'Zone C') },
  get lag_24() { return t('Cùng giờ hôm qua', 'Same hour yesterday') },
  get lag_48() { return t('Cùng giờ 2 ngày trước', 'Same hour 2 days ago') },
  get lag_168() { return t('Cùng giờ tuần trước', 'Same hour last week') },
  get same_hour_mean_7d() { return t('TB cùng giờ 7 ngày', 'Same-hour mean, 7 days') },
  get roll_mean_24_lag24() { return t('TB 24 giờ (trễ 24 giờ)', '24 h mean (24 h lag)') },
  get roll_max_24_lag24() { return t('Max 24 giờ (trễ 24 giờ)', '24 h max (24 h lag)') },
}

/** Horizontal bars (single series): value at the tip, 4px rounded data-end, <=24px thick. */
function ImportanceBars({ items }) {
  const max = Math.max(...items.map((i) => i.share), 0.0001)
  return (
    <ul className="space-y-1.5">
      {items.map((it) => (
        <li key={it.feature} className="grid grid-cols-[10rem_1fr] items-center gap-3 text-sm">
          <span className="secondary truncate" title={it.feature}>
            {FEATURE_LABELS[it.feature] || it.feature}
          </span>
          <span className="flex items-center gap-2">
            <span
              className="h-3.5 rounded-r-[4px]"
              style={{ width: `${(it.share / max) * 85}%`, background: 'var(--series-1)', minWidth: 2 }}
              title={`${(it.share * 100).toFixed(1)}%`}
            />
            <span className="text-xs tabular-nums secondary">{(it.share * 100).toFixed(1)}%</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export default function AdminAi() {
  const { push } = useToast()
  const [metrics, setMetrics] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null)
  const [days, setDays] = useState(180)

  const load = useCallback(() => {
    api
      .aiMetrics()
      .then((m) => {
        setMetrics(m)
        setError(null)
      })
      .catch((e) => {
        setMetrics(null)
        setError(e)
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const run = async (kind) => {
    setBusy(kind)
    try {
      if (kind === 'synthetic') {
        const r = await api.aiSynthetic(Number(days))
        push({ title: t('Đã sinh dữ liệu tổng hợp', 'Synthetic data generated'), message: t(`${r.rows} dòng mới, tổng ${r.totalRows}`, `New rows: ${r.rows}, total: ${r.totalRows}`), tone: 'good' })
      } else {
        await api.aiTrain()
        push({ title: t('Huấn luyện xong', 'Training finished'), tone: 'good' })
        load()
      }
    } catch (e) {
      push({ title: t('Thao tác thất bại', 'Action failed'), message: errorMessage(e), tone: 'critical' })
    } finally {
      setBusy(null)
    }
  }

  const models = metrics ? Object.entries(metrics.models) : []

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('Mô hình dự báo', 'Forecast model')}</h1>
        <p className="secondary text-sm">{t('So sánh LightGBM với đường cơ sở trung bình trượt trên tập kiểm thử (dữ liệu chưa thấy).', 'LightGBM compared with a moving-average baseline on the test set (unseen data).')}</p>
      </div>

      <section className="card p-4 flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="label block">{t('Số ngày dữ liệu tổng hợp', 'Days of synthetic data')}</span>
          <input type="number" min={14} max={730} className="input w-28" value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
        <button className="btn" disabled={Boolean(busy)} onClick={() => run('synthetic')}>
          {busy === 'synthetic' ? t('Đang sinh…', 'Generating…') : t('Sinh dữ liệu lịch sử', 'Generate history')}
        </button>
        <button className="btn btn-primary" disabled={Boolean(busy)} onClick={() => run('train')}>
          {busy === 'train' ? t('Đang huấn luyện…', 'Training…') : t('Huấn luyện lại', 'Retrain')}
        </button>
        <p className="text-xs muted basis-full">{t('Huấn luyện có thể mất vài chục giây. Dữ liệu tổng hợp được ghi vào bảng hourly_occupancy_stats.', 'Training can take tens of seconds. Synthetic data is written to the hourly_occupancy_stats table.')}</p>
      </section>

      {error && (
        <div className="card p-4">
          <p className="font-semibold">{t('Chưa có số liệu mô hình', 'No model metrics yet')}</p>
          <p className="text-sm secondary">{errorMessage(error)}</p>
        </div>
      )}

      {metrics && (
        <>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="card p-4">
              <p className="label">{t('Giảm MAE so với cơ sở', 'MAE reduction vs baseline')}</p>
              <p className="text-3xl font-semibold mt-1">{metrics.improvementPct?.mae ?? '—'}%</p>
            </div>
            <div className="card p-4">
              <p className="label">{t('Giảm RMSE so với cơ sở', 'RMSE reduction vs baseline')}</p>
              <p className="text-3xl font-semibold mt-1">{metrics.improvementPct?.rmse ?? '—'}%</p>
            </div>
            <div className="card p-4">
              <p className="label">{t('Huấn luyện lúc', 'Trained at')}</p>
              <p className="text-lg font-semibold mt-1">{formatDateTime(metrics.trainedAt)}</p>
              <p className="text-xs secondary">
                {metrics.trainRows?.toLocaleString(getLocale())} {t('dòng train ·', 'train rows ·')} {metrics.testRows?.toLocaleString(getLocale())} {t('dòng test', 'test rows')}
              </p>
            </div>
          </div>

          <section className="card overflow-x-auto">
            <h2 className="font-semibold p-4 pb-2">{t('Chỉ số đánh giá (toàn bộ)', 'Evaluation metrics (overall)')}</h2>
            <table className="data">
              <thead>
                <tr>
                  <th>{t('Chỉ số', 'Metric')}</th>
                  {models.map(([key, m]) => (
                    <th key={key}>
                      {m.label || key}
                      {metrics.bestModel === key && ' ★'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {METRICS.map(([key, label, hint, fmt]) => (
                  <tr key={key}>
                    <td title={t(...hint)}>
                      <span className="font-semibold">{label}</span> <span className="text-xs muted">{t(...hint)}</span>
                    </td>
                    {models.map(([mk, m]) => (
                      <td key={mk}>{fmt(m[key])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {metrics.testPeriod && (
              <p className="text-xs muted p-4 pt-2">
                {t('Tập kiểm thử:', 'Test set:')} {formatDateTime(metrics.testPeriod.from)} → {formatDateTime(metrics.testPeriod.to)} ·{' '}
                {metrics.horizon}
              </p>
            )}
          </section>

          {metrics.perZone && (
            <section className="card overflow-x-auto">
              <h2 className="font-semibold p-4 pb-2">{t('MAE theo khu', 'MAE by zone')}</h2>
              <table className="data">
                <thead>
                  <tr>
                    <th>{t('Khu', 'Zone')}</th>
                    {models.map(([key, m]) => (
                      <th key={key}>{m.label || key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(metrics.perZone).map(([zone, byModel]) => (
                    <tr key={zone}>
                      <td className="font-semibold">{t('Khu', 'Zone')} {zone}</td>
                      {models.map(([key]) => (
                        <td key={key}>{byModel[key]?.mae?.toFixed(4) ?? '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {metrics.featureImportance?.length > 0 && (
            <section className="card p-4 space-y-3">
              <h2 className="font-semibold">{t('Mức độ quan trọng của đặc trưng (LightGBM, gain)', 'Feature importance (LightGBM, gain)')}</h2>
              <ImportanceBars items={metrics.featureImportance.slice(0, 10)} />
            </section>
          )}
        </>
      )}
    </div>
  )
}
