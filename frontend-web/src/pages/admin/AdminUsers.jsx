import { Fragment, useEffect, useState } from 'react'
import { useToast } from '../../components/Toasts'
import { api } from '../../lib/api'
import { errorMessage } from '../../lib/errors'
import { formatDateTime } from '../../lib/format'
import { t } from '../../lib/i18n'

function CreditForm({ user, onDone, onCancel }) {
  const { push } = useToast()
  const [delta, setDelta] = useState(10)
  const [reason, setReason] = useState('')
  const [clearBan, setClearBan] = useState(Boolean(user.bannedUntil))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const updated = await api.adjustCredit(user.id, Number(delta), reason.trim(), clearBan)
      push({ title: t(`Đã cập nhật ${user.studentCode}`, `Updated ${user.studentCode}`), message: t(`Điểm uy tín: ${updated.creditScore}`, `Credit score: ${updated.creditScore}`), tone: 'good' })
      onDone(updated)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-wrap items-end gap-2 p-3 bg-[var(--surface-2)] rounded-lg" onSubmit={submit}>
      <label className="space-y-1">
        <span className="label block">{t('Điều chỉnh (±)', 'Adjustment (±)')}</span>
        <input type="number" min={-100} max={100} className="input w-24" value={delta} onChange={(e) => setDelta(e.target.value)} required />
      </label>
      <label className="space-y-1 flex-1 min-w-[12rem]">
        <span className="label block">{t('Lý do', 'Reason')}</span>
        <input className="input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('VD: khiếu nại được chấp nhận', 'E.g. appeal accepted')} required />
      </label>
      <label className="flex items-center gap-1.5 text-sm pb-2">
        <input type="checkbox" checked={clearBan} onChange={(e) => setClearBan(e.target.checked)} />
        {t('Gỡ khoá', 'Lift suspension')}
      </label>
      <button className="btn btn-primary btn-sm" disabled={busy}>
        {t('Lưu', 'Save')}
      </button>
      <button type="button" className="btn btn-sm" onClick={onCancel}>
        {t('Huỷ', 'Cancel')}
      </button>
      {error && <p className="w-full text-sm text-[var(--critical)]">{error}</p>}
    </form>
  )
}

export default function AdminUsers() {
  const { push } = useToast()
  const [q, setQ] = useState('')
  const [users, setUsers] = useState([])
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(null)

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .users(q, 100)
        .then((list) => {
          setUsers(list)
          setError(null)
        })
        .catch((e) => setError(errorMessage(e)))
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  const resetFace = async (u) => {
    if (!window.confirm(t(`Xoá khuôn mặt đã đăng ký của ${u.studentCode}? Sinh viên sẽ đăng ký lại ở lần đặt ghế tới.`, `Delete the enrolled face of ${u.studentCode}? The student will enrol again at the next booking.`))) return
    try {
      await api.adminFaceReset(u.id)
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, faceEnrolled: false } : x)))
      push({ title: t(`Đã đặt lại khuôn mặt của ${u.studentCode}`, `Face data of ${u.studentCode} reset`), tone: 'good' })
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('Sinh viên & điểm uy tín', 'Students & credit scores')}</h1>
      <input
        className="input max-w-md"
        placeholder={t('Tìm theo mã SV, tên hoặc email', 'Search by student ID, name or email')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label={t('Tìm sinh viên', 'Search students')}
      />
      {error && <p className="text-sm text-[var(--critical)]">{error}</p>}
      <section className="card overflow-x-auto">
        <table className="data">
          <thead>
            <tr>
              <th>{t('Mã', 'ID')}</th>
              <th>{t('Họ tên', 'Full name')}</th>
              <th>Email</th>
              <th>{t('Vai trò', 'Role')}</th>
              <th>{t('Uy tín', 'Credit')}</th>
              <th>{t('Đặt chỗ', 'Booking')}</th>
              <th>{t('Khuôn mặt', 'Face')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <Fragment key={u.id}>
                <tr>
                  <td className="font-semibold">{u.studentCode}</td>
                  <td>{u.fullName}</td>
                  <td className="secondary">{u.email}</td>
                  <td>{u.role === 'ADMIN' ? t('Quản trị', 'Admin') : t('Sinh viên', 'Student')}</td>
                  <td className="font-semibold">{u.creditScore}</td>
                  <td>
                    {u.canBook ? (
                      <span className="chip tone-good">
                        <span className="dot" />
                        {t('Được phép', 'Allowed')}
                      </span>
                    ) : (
                      <span className="chip tone-critical" title={u.bannedUntil ? t(`Khoá đến ${formatDateTime(u.bannedUntil)}`, `Suspended until ${formatDateTime(u.bannedUntil)}`) : undefined}>
                        <span className="dot" />
                        {u.bannedUntil ? t(`Khoá đến ${formatDateTime(u.bannedUntil)}`, `Suspended until ${formatDateTime(u.bannedUntil)}`) : t('Không đủ điểm', 'Not enough points')}
                      </span>
                    )}
                  </td>
                  <td>
                    {u.role === 'ADMIN' ? null : u.faceEnrolled ? (
                      <span className="flex items-center gap-2">
                        <span className="chip tone-good">
                          <span className="dot" />
                          {t('Đã đăng ký', 'Enrolled')}
                        </span>
                        <button className="btn btn-sm" onClick={() => resetFace(u)} aria-label={t(`Đặt lại khuôn mặt ${u.studentCode}`, `Reset face of ${u.studentCode}`)}>
                          {t('Đặt lại', 'Reset')}
                        </button>
                      </span>
                    ) : (
                      <span className="muted text-sm">{t('Chưa đăng ký', 'Not enrolled')}</span>
                    )}
                  </td>
                  <td>
                    {u.role !== 'ADMIN' && (
                      <button className="btn btn-sm" onClick={() => setEditing(editing === u.id ? null : u.id)}>
                        {t('Điều chỉnh', 'Adjust')}
                      </button>
                    )}
                  </td>
                </tr>
                {editing === u.id && (
                  <tr>
                    <td colSpan={8}>
                      <CreditForm
                        user={u}
                        onCancel={() => setEditing(null)}
                        onDone={(updated) => {
                          setUsers((list) => list.map((x) => (x.id === updated.id ? updated : x)))
                          setEditing(null)
                        }}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
