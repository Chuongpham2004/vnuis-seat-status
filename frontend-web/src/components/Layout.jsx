import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useRealtimeStatus } from '../realtime/RealtimeContext'
import BrandMark from './BrandMark'
import { setLang, t } from '../lib/i18n'

const STUDENT_LINKS = [
  { to: '/', get label() { return t('Sơ đồ', 'Map') }, end: true },
  { to: '/me', get label() { return t('Chỗ của tôi', 'My seat') }, student: true },
  { to: '/forecast', get label() { return t('Dự báo', 'Forecast') } },
  { to: '/assistant', get label() { return t('Trợ lý', 'Assistant') }, student: true },
]

const ADMIN_LINKS = [
  { to: '/admin', get label() { return t('Tổng quan', 'Overview') }, end: true },
  { to: '/admin/devices', get label() { return t('Thiết bị', 'Devices') } },
  { to: '/admin/users', get label() { return t('Sinh viên', 'Students') } },
  { to: '/admin/qr', get label() { return t('Mã QR', 'QR codes') } },
  { to: '/admin/ai', get label() { return t('Mô hình', 'Model') } },
]

const CONNECTION = {
  connected: [['Trực tiếp', 'Live'], 'var(--good)'],
  connecting: [['Đang kết nối', 'Connecting'], 'var(--warning)'],
  disconnected: [['Mất kết nối', 'Disconnected'], 'var(--critical)'],
}

function ConnectionStatus({ compact = false }) {
  const status = useRealtimeStatus()
  const [label, color] = CONNECTION[status] || CONNECTION.disconnected
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium" title={t('Kết nối thời gian thực tới máy chủ', 'Real-time connection to the server')}>
      <span className="dot" style={{ background: color }} />
      <span className={compact ? 'sr-only' : ''}>{t(...label)}</span>
    </span>
  )
}

/** Shows the language you would switch to, named in that language. */
function LanguageSwitch() {
  const next = t('en', 'vi')
  const label = t('Switch to English', 'Chuyển sang tiếng Việt')
  return (
    <button type="button" className="btn btn-sm" lang={next} title={label} aria-label={label} onClick={() => setLang(next)}>
      {next.toUpperCase()}
    </button>
  )
}

function useNavLinks() {
  const { user, isAdmin } = useAuth()
  const student = STUDENT_LINKS.filter((l) => !l.student || (user && !isAdmin))
  return { student, admin: isAdmin ? ADMIN_LINKS : [] }
}

function DesktopLink({ to, label, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        'relative flex items-center h-16 text-sm whitespace-nowrap transition-colors ' +
        (isActive
          ? 'font-semibold text-[var(--ink-primary)] after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t after:bg-[var(--ink-primary)]'
          : 'font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')
      }
    >
      {label}
    </NavLink>
  )
}

function MobileLink({ to, label, end, onNavigate }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        'block rounded-[var(--radius-sm)] px-3 py-2.5 text-[0.95rem] ' +
        (isActive ? 'bg-[var(--sign)] text-[var(--sign-ink)] font-semibold' : 'hover:bg-[var(--surface-2)]')
      }
    >
      {label}
    </NavLink>
  )
}

function UserBlock({ onLogout, align = 'right' }) {
  const { user, isAdmin } = useAuth()
  if (!user) {
    return (
      <Link to="/login" className="btn btn-primary btn-sm">
        {t('Đăng nhập', 'Sign in')}
      </Link>
    )
  }
  return (
    <div className="flex items-center gap-3">
      <div className={(align === 'right' ? 'text-right' : 'text-left') + ' leading-tight'}>
        <p className="text-sm font-semibold">{user.fullName}</p>
        <p className="text-xs secondary">{isAdmin ? t('Thủ thư', 'Librarian') : t(`${user.studentCode}, uy tín ${user.creditScore}`, `${user.studentCode}, credit ${user.creditScore}`)}</p>
      </div>
      <button className="btn btn-sm" onClick={onLogout}>
        {t('Đăng xuất', 'Sign out')}
      </button>
    </div>
  )
}

function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { student, admin } = useNavLinks()
  const [open, setOpen] = useState(false)
  const [openedAt, setOpenedAt] = useState(location.pathname)

  // Close the mobile menu after navigating (also covers the browser back button).
  if (open && openedAt !== location.pathname) setOpen(false)

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const handleLogout = () => {
    setOpen(false)
    logout()
    navigate('/')
  }

  return (
    <header className="no-print sticky top-0 z-30 bg-[var(--paper)]/95 backdrop-blur border-b border-[var(--border)]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center gap-4 xl:gap-8">
        <Link to="/" className="flex items-center gap-2.5 shrink-0" aria-label={t('Thư viện VNU-IS, về trang sơ đồ', 'VNU-IS Library, back to the map')}>
          <BrandMark size={34} />
          <span className="leading-none">
            <span className="block text-[1.02rem] font-extrabold tracking-tight">{t('Thư viện VNU-IS', 'VNU-IS Library')}</span>
            <span className="block text-xs secondary mt-1">{t('Không gian tự học', 'Study space')}</span>
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-3 xl:gap-6 h-full" aria-label={t('Điều hướng chính', 'Main navigation')}>
          {student.map((l) => (
            <DesktopLink key={l.to} {...l} />
          ))}
          {admin.length > 0 && (
            <>
              <span className="w-px h-5 bg-[var(--axis)]" aria-hidden />
              <span className="text-xs font-semibold muted -mr-2">{t('Thủ thư', 'Librarian')}</span>
              {admin.map((l) => (
                <DesktopLink key={l.to} {...l} />
              ))}
            </>
          )}
        </nav>

        <div className="ml-auto flex items-center gap-3 xl:gap-5">
          <span className="hidden sm:block secondary">
            <ConnectionStatus />
          </span>
          <span className="hidden lg:block">
            <UserBlock onLogout={handleLogout} />
          </span>
          <span className="sm:hidden">
            <ConnectionStatus compact />
          </span>
          <LanguageSwitch />
          <button
            type="button"
            className="lg:hidden btn btn-sm"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => {
              setOpenedAt(location.pathname)
              setOpen((v) => !v)
            }}
          >
            {open ? t('Đóng', 'Close') : 'Menu'}
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-menu" className="lg:hidden border-t border-[var(--border)] bg-[var(--surface-1)]">
          <nav className="max-w-[1400px] mx-auto px-4 sm:px-6 py-3 grid gap-1" aria-label={t('Điều hướng chính', 'Main navigation')}>
            {student.map((l) => (
              <MobileLink key={l.to} {...l} onNavigate={() => setOpen(false)} />
            ))}
            {admin.length > 0 && (
              <>
                <p className="text-xs font-semibold muted px-3 pt-3 pb-1">{t('Thủ thư', 'Librarian')}</p>
                {admin.map((l) => (
                  <MobileLink key={l.to} {...l} onNavigate={() => setOpen(false)} />
                ))}
              </>
            )}
            <div className="mt-2 pt-3 border-t border-[var(--grid)] flex items-center justify-between gap-3 px-1">
              {user ? (
                <UserBlock onLogout={handleLogout} align="left" />
              ) : (
                <Link to="/login" className="btn btn-primary w-full" onClick={() => setOpen(false)}>
                  {t('Đăng nhập', 'Sign in')}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}

function Footer() {
  const { student } = useNavLinks()
  return (
    <footer className="no-print mt-12 bg-[var(--sign)] text-[var(--sign-ink)]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-10 grid gap-8 md:grid-cols-[1.4fr_1fr_1.4fr]">
        <div className="space-y-3 max-w-sm">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} inverted />
            <span className="font-extrabold tracking-tight">{t('Thư viện VNU-IS', 'VNU-IS Library')}</span>
          </div>
          <p className="text-sm opacity-75">
            {t('Không gian tự học của Trường Quốc tế, Đại học Quốc gia Hà Nội. Cảm biến dưới mỗi ghế cho biết chỗ nào đang trống, theo thời gian thực.', 'The study space of the International School, Vietnam National University, Hanoi. A sensor under each seat shows which places are free, in real time.')}
          </p>
        </div>

        <nav aria-label={t('Liên kết cuối trang', 'Footer links')}>
          <p className="text-sm font-semibold mb-3">{t('Trang', 'Pages')}</p>
          <ul className="space-y-2 text-sm">
            {student.map((l) => (
              <li key={l.to}>
                <Link to={l.to} className="opacity-75 hover:opacity-100 hover:underline underline-offset-4">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <p className="text-sm font-semibold mb-3">{t('Cách giữ chỗ', 'How to get a seat')}</p>
          <ol className="space-y-2 text-sm opacity-75 list-decimal pl-5">
            <li>{t('Chọn một ghế trống trên sơ đồ hoặc nhờ trợ lý tìm giúp.', 'Pick a free seat on the map, or ask the assistant to find one.')}</li>
            <li>{t('Đến bàn, ngồi xuống và quét mã QR dán trên bàn để check-in.', 'Go to the desk, sit down and scan the QR code on it to check in.')}</li>
            <li>{t('Khi về, bấm trả chỗ để người khác dùng và được cộng điểm uy tín.', 'When you leave, check out so others can use the seat and you earn credit points.')}</li>
          </ol>
        </div>
      </div>

      <div className="border-t border-white/15">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs opacity-75">
          <p>{t('© 2026 Thư viện VNU-IS, Trường Quốc tế, ĐHQGHN.', '© 2026 VNU-IS Library, International School, VNU Hanoi.')}</p>
          <p className="flex items-center gap-4">
            <span>{t('Đồ án tốt nghiệp: nền tảng không gian tự học dựa trên IoT và AI', 'Graduation thesis: a study space platform based on IoT and AI')}</span>
            <ConnectionStatus />
          </p>
        </div>
      </div>
    </footer>
  )
}

export default function Layout() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
