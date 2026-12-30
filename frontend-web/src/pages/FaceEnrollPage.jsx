import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import FaceCheck from '../components/FaceCheck'
import { useToast } from '../components/Toasts'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import { t } from '../lib/i18n'

/** Enrol (first booking) or manage the student's face template. */
export default function FaceEnrollPage() {
  const [params] = useSearchParams()
  const seat = params.get('seat')
  const navigate = useNavigate()
  const { refreshUser } = useAuth()
  const { push } = useToast()
  const [status, setStatus] = useState(null)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    api
      .faceStatus()
      .then(setStatus)
      .catch((e) => setError(errorMessage(e)))
  }, [])

  const enrolled = async (s) => {
    setStatus(s)
    refreshUser().catch(() => {})
    push({
      title: t('Đã đăng ký khuôn mặt', 'Face enrolled'),
      message: seat ? t(`Giờ bạn có thể đặt ghế ${seat}.`, `You can now book seat ${seat}.`) : t('Lần sau đặt ghế chỉ cần xác thực nhanh.', 'Next time you book, a quick check is enough.'),
      tone: 'good',
    })
    navigate(seat ? `/?seat=${encodeURIComponent(seat)}` : '/')
  }

  const withdraw = async () => {
    if (!window.confirm(t('Xoá dữ liệu khuôn mặt? Bạn sẽ phải đăng ký lại trước lần đặt ghế tiếp theo.', 'Delete your face data? You will have to enrol again before your next booking.'))) return
    try {
      await api.faceDelete()
      setStatus({ ...status, enrolled: false, enrolledAt: null })
      refreshUser().catch(() => {})
      push({ title: t('Đã xoá dữ liệu khuôn mặt', 'Face data deleted'), tone: 'good' })
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold">{t('Khuôn mặt của tôi', 'My face data')}</h1>
        <p className="secondary text-sm">
          {t('Mỗi lần đặt ghế, hệ thống xác nhận đúng chủ tài khoản bằng khuôn mặt, để không ai giữ chỗ hộ người khác.', 'Each time you book, the system confirms by face that you own the account, so nobody can hold a seat for someone else.')}
        </p>
      </div>
      {error && (
        <p className="text-sm text-[var(--critical)]" role="alert">
          {error}
        </p>
      )}
      {!status && !error && <p className="muted">{t('Đang tải…', 'Loading…')}</p>}

      {status?.enrolled && (
        <section className="card p-5 space-y-3">
          <p className="chip tone-good w-fit">
            <span className="dot" />
            {t('Đã đăng ký', 'Enrolled')} {status.enrolledAt && t(`lúc ${formatDateTime(status.enrolledAt)}`, `on ${formatDateTime(status.enrolledAt)}`)}
          </p>
          <p className="text-sm secondary">
            {t('Cần đăng ký lại (đổi kiểu tóc, kính…)? Hãy nhờ thủ thư đặt lại, hoặc xoá dữ liệu rồi đăng ký lại.', 'Need to enrol again (new hairstyle, glasses…)? Ask a librarian to reset it, or delete the data and enrol again.')}
          </p>
          <div className="flex gap-2">
            <Link to="/" className="btn btn-primary">
              {t('Về sơ đồ ghế', 'Back to the seat map')}
            </Link>
            <button className="btn btn-danger" onClick={withdraw}>
              {t('Xoá dữ liệu khuôn mặt', 'Delete face data')}
            </button>
          </div>
        </section>
      )}

      {status && !status.enrolled && (
        <section className="card p-5 space-y-4">
          {seat && (
            <p className="text-sm">
              {t('Đăng ký một lần để đặt ghế', 'Enrol once to book seat')} <strong>{seat}</strong>{t('. Mất khoảng 10 giây.', '. It takes about 10 seconds.')}
            </p>
          )}
          <ul className="text-sm secondary list-disc pl-5 space-y-1">
            <li>{t('Camera chụp vài khung hình khi bạn nhìn thẳng và quay đầu trái/phải.', 'The camera takes a few frames while you look straight ahead and turn your head left/right.')}</li>
            <li>
              {t('Ảnh', 'Photos are')} <strong>{t('không được lưu', 'not stored')}</strong>{t('; hệ thống chỉ giữ một vector đặc trưng 512 chiều (ArcFace) để so khớp.', '; the system only keeps a 512-dimension feature vector (ArcFace) for matching.')}
            </li>
            <li>{t('Bạn có thể xoá dữ liệu này bất cứ lúc nào tại trang này.', 'You can delete this data at any time on this page.')}</li>
          </ul>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              {t('Tôi đồng ý cho thư viện xử lý dữ liệu khuôn mặt (dữ liệu sinh trắc học) của tôi chỉ để xác thực khi đặt chỗ, theo Nghị định 13/2023/NĐ-CP.', 'I agree that the library may process my face data (biometric data) only to verify me when booking, under Decree 13/2023/NĐ-CP.')}
            </span>
          </label>
          <FaceCheck mode="enroll" consent={consent} onSuccess={enrolled} />
        </section>
      )}
    </div>
  )
}
