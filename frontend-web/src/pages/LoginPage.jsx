import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { errorMessage } from '../lib/errors'
import { t } from '../lib/i18n'

const DEMO_ACCOUNTS = [
  ['SV001', ['Sinh viên (100 điểm)', 'Student (100 points)']],
  ['SV005', ['Sinh viên (65 điểm, demo khoá)', 'Student (65 points, ban demo)']],
  ['ADMIN001', ['Thủ thư / quản trị', 'Librarian / admin']],
]

export default function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  if (user) return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/'} replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const me = await login(username.trim(), password)
      const from = location.state?.from
      navigate(from || (me.role === 'ADMIN' ? '/admin' : '/'), { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-sm mx-auto mt-8 space-y-4">
      <form className="card p-6 space-y-4" onSubmit={submit}>
        <div>
          <h1 className="text-xl font-bold">{t('Đăng nhập', 'Sign in')}</h1>
          <p className="text-sm secondary">{t('Dùng mã sinh viên hoặc email trường.', 'Use your student ID or school email.')}</p>
        </div>
        <div className="space-y-1">
          <label className="label" htmlFor="username">
            {t('Mã sinh viên / email', 'Student ID / email')}
          </label>
          <input
            id="username"
            className="input"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div className="space-y-1">
          <label className="label" htmlFor="password">
            {t('Mật khẩu', 'Password')}
          </label>
          <input
            id="password"
            type="password"
            className="input"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && (
          <p className="text-sm text-[var(--critical)]" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? t('Đang đăng nhập…', 'Signing in…') : t('Đăng nhập', 'Sign in')}
        </button>
      </form>

      {(import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true') && (
        <div className="card p-4 text-sm space-y-2">
          <p className="label">{t('Tài khoản demo (mật khẩu Password@123)', 'Demo accounts (password Password@123)')}</p>
          <div className="flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map(([code, label]) => (
              <button
                key={code}
                type="button"
                className="btn btn-sm"
                title={t(...label)}
                onClick={() => {
                  setUsername(code)
                  setPassword('Password@123')
                }}
              >
                {code}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
