import { OFFERED_META, SEAT_STATUS, SEAT_STATUS_ORDER } from '../lib/seatStatus'
import { t } from '../lib/i18n'

export default function StatusLegend({ counts, showMine = true }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm" aria-label={t('Chú thích trạng thái ghế', 'Seat status legend')}>
      {SEAT_STATUS_ORDER.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={'swatch ' + SEAT_STATUS[s].className} />
          <span className="secondary">
            {SEAT_STATUS[s].icon} {SEAT_STATUS[s].label}
            {counts && <span className="font-semibold text-[var(--ink-primary)]"> {counts[s] ?? 0}</span>}
          </span>
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className={'swatch ' + OFFERED_META.className} />
        <span className="secondary">
          {OFFERED_META.icon} {OFFERED_META.label}
          {counts && <span className="font-semibold text-[var(--ink-primary)]"> {counts.OFFERED ?? 0}</span>}
        </span>
      </li>
      <li className="flex items-center gap-1.5">
        <span className="swatch swatch-offline" />
        <span className="secondary">{t('Cảm biến mất kết nối', 'Sensor offline')}</span>
      </li>
      <li className="secondary">{t('⚡ ổ điện', '⚡ power outlet')}</li>
      <li className="flex items-center gap-1.5 secondary">
        <span className="inline-block w-5 h-3 rounded-full border border-[var(--ink-secondary)]" /> {t('bàn nhóm', 'group table')}
      </li>
      {showMine && <li className="secondary">{t('★ ghế của bạn', '★ your seat')}</li>}
    </ul>
  )
}
