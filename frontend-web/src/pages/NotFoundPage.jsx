import { Link } from 'react-router-dom'
import { t } from '../lib/i18n'

export default function NotFoundPage() {
  return (
    <div className="card p-6 max-w-md">
      <p className="font-semibold">{t('Không tìm thấy trang.', 'Page not found.')}</p>
      <Link to="/" className="text-[var(--accent)] font-semibold text-sm">
        {t('Về bản đồ ghế', 'Back to the seat map')}
      </Link>
    </div>
  )
}
