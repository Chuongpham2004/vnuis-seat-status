import FaceCheck from './FaceCheck'
import { t } from '../lib/i18n'

/** Dialog running the face check before a booking. */
export default function FaceVerifyModal({ seatCode, onVerified, onClose }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ink-primary)]/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-verify-title"
    >
      <div className="card w-full max-w-sm space-y-3 p-5">
        <div>
          <h2 id="face-verify-title" className="text-lg font-bold">
            {t('Xác thực khuôn mặt', 'Face verification')}
          </h2>
          <p className="text-sm secondary">{t('Xác nhận đúng là bạn trước khi giữ ghế', 'Confirm it is you before booking seat')} {seatCode}.</p>
        </div>
        <FaceCheck mode="verify" onSuccess={onVerified} onCancel={onClose} />
      </div>
    </div>
  )
}
