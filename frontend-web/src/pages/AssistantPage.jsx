import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { useFaceBooking } from '../hooks/useFaceBooking'
import { api } from '../lib/api'
import { errorMessage } from '../lib/errors'
import { formatTime } from '../lib/format'
import { t } from '../lib/i18n'

const SESSION_KEY = 'library.chatSession'
const EXAMPLES = [
  ['Tìm cho mình một chỗ yên tĩnh có ổ cắm', 'Find me a quiet seat with a power outlet'],
  ['Khu B lúc 15h có đông không?', 'Is zone B busy at 15:00?'],
  ['Mình cần bàn nhóm cho 4 người', 'I need a group table for 4 people'],
  ['Find me a quiet seat with a power outlet', 'Tìm cho mình một chỗ yên tĩnh có ổ cắm'],
]

const TOOL_LABELS = {
  get find_optimal_seats() { return t('Tìm ghế phù hợp', 'Find suitable seats') },
  get get_occupancy_forecast() { return t('Dự báo mật độ', 'Occupancy forecast') },
  get reserve_seat() { return t('Đặt ghế', 'Book a seat') },
}

// Kept outside the page, which is remounted when the language changes.
let transcript = { userId: null, messages: [] }

function ToolCalls({ calls }) {
  if (!calls?.length) return null
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer muted">{t('Công cụ đã gọi (', 'Tools called (')}{calls.length})</summary>
      <ul className="mt-1 space-y-1">
        {calls.map((c, i) => (
          <li key={i} className="rounded bg-[var(--surface-2)] p-2 font-mono break-all">
            <span className={c.ok ? 'text-[var(--good-text)]' : 'text-[var(--critical)]'}>{c.ok ? '✓' : '✗'}</span>{' '}
            {TOOL_LABELS[c.name] || c.name}({JSON.stringify(c.arguments)})
            {!c.ok && c.error && <span className="block text-[var(--critical)]">{c.error.code}: {c.error.detail}</span>}
          </li>
        ))}
      </ul>
    </details>
  )
}

/** Seat the assistant tried to book but that needs the face check first (done by the web app). */
function faceBlockedSeat(r) {
  const call = r.toolCalls?.find((c) => c.name === 'reserve_seat' && !c.ok && c.error?.code === 'FACE_VERIFICATION_REQUIRED')
  return call ? call.arguments?.seat_code : null
}

function Message({ m, onBook, onFaceBook, busy }) {
  if (m.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[80%] rounded-2xl rounded-br-sm bg-[var(--accent)] text-white px-4 py-2 whitespace-pre-wrap">
          {m.text}
        </p>
      </div>
    )
  }
  if (m.role === 'error') {
    return <p className="text-sm text-[var(--critical)]">{m.text}</p>
  }
  const r = m.data
  const faceSeat = !r.reservation && faceBlockedSeat(r)
  return (
    <div className="flex">
      <div className="max-w-[85%] rounded-2xl rounded-bl-sm card px-4 py-3">
        <p className="whitespace-pre-wrap">{r.reply}</p>
        {r.suggestedSeats?.length > 0 && !r.reservation && (
          <div className="flex flex-wrap gap-2 mt-3">
            {r.suggestedSeats.map((s) => (
              <button key={s.seatCode} className="btn btn-sm" disabled={busy} onClick={() => onBook(s.seatCode)}>
                {t('Đặt', 'Book')} {s.seatCode}
                <span className="muted font-normal">
                  {s.hasPowerOutlet ? ' ⚡' : ''}
                  {s.quietZone ? ' 🤫' : ''}{t(', khu đang dùng', ', zone in use:')} {s.zoneOccupancyPercent}%
                </span>
              </button>
            ))}
          </div>
        )}
        {faceSeat && (
          <button className="btn btn-primary btn-sm mt-3" disabled={busy} onClick={() => onFaceBook(faceSeat)}>
            {t('Xác thực khuôn mặt và đặt', 'Verify face and book')} {faceSeat}
          </button>
        )}
        {r.reservation && (
          <div className="mt-3 rounded-lg bg-[var(--surface-2)] p-3 text-sm">
            {t('✅ Đã giữ ghế', '✅ Booked seat')} <strong>{r.reservation.seatCode}</strong>
            {r.reservation.expireAt && <> {t('— check-in trước', '— check in before')} {formatTime(r.reservation.expireAt)}</>}.{' '}
            <Link to="/me" className="text-[var(--accent)] font-semibold">
              {t('Xem chỗ của tôi', 'View my seat')}
            </Link>
          </div>
        )}
        <ToolCalls calls={r.toolCalls} />
        <p className="text-[10px] muted mt-1">engine: {r.engine}</p>
      </div>
    </div>
  )
}

export default function AssistantPage() {
  const { user, refreshUser } = useAuth()
  const [messages, setMessages] = useState(() => (transcript.userId === user.id ? transcript.messages : []))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionId, setSessionId] = useState(() => sessionStorage.getItem(SESSION_KEY))
  const endRef = useRef(null)
  const faceBooking = useFaceBooking({
    onBooked: (reservation) => {
      setMessages((list) => [
        ...list,
        {
          role: 'assistant',
          data: { reply: t(`Đã xác thực khuôn mặt và giữ ghế ${reservation.seatCode} cho bạn.`, `Your face is verified and seat ${reservation.seatCode} is booked for you.`), reservation, engine: 'face-check' },
        },
      ])
      refreshUser().catch(() => {})
    },
    onError: (e) => setMessages((list) => [...list, { role: 'error', text: errorMessage(e) }]),
  })

  useEffect(() => {
    transcript = { userId: user.id, messages }
  }, [user.id, messages])

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const send = async (text) => {
    const message = text.trim()
    if (!message || busy) return
    setInput('')
    setMessages((list) => [...list, { role: 'user', text: message }])
    setBusy(true)
    try {
      const res = await api.chat(message, sessionId || undefined)
      if (res.sessionId && res.sessionId !== sessionId) {
        setSessionId(res.sessionId)
        sessionStorage.setItem(SESSION_KEY, res.sessionId)
      }
      setMessages((list) => [...list, { role: 'assistant', data: res }])
      if (res.reservation) refreshUser().catch(() => {})
    } catch (e) {
      setMessages((list) => [...list, { role: 'error', text: errorMessage(e) }])
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    sessionStorage.removeItem(SESSION_KEY)
    setSessionId(null)
    setMessages([])
  }

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-4" style={{ minHeight: 'calc(100vh - 8rem)' }}>
      <div className="flex items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{t('Trợ lý AI', 'AI assistant')}</h1>
          <p className="secondary text-sm">{t('Hỏi bằng tiếng Việt hoặc tiếng Anh. Trợ lý có thể tìm ghế, xem dự báo và đặt chỗ giúp bạn.', 'Ask in Vietnamese or English. The assistant can find seats, check the forecast and book for you.')}</p>
        </div>
        {messages.length > 0 && (
          <button className="btn btn-sm" onClick={reset}>
            {t('Cuộc trò chuyện mới', 'New conversation')}
          </button>
        )}
      </div>

      <div className="flex-1 space-y-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="card p-4 space-y-2">
            <p className="label">{t('Thử hỏi', 'Try asking')}</p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((pair) => t(...pair)).map((ex) => (
                <button key={ex} className="btn btn-sm" onClick={() => send(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <Message
            key={i}
            m={m}
            busy={busy || faceBooking.busy}
            onBook={(code) => send(t(`Đặt ghế ${code}`, `Book seat ${code}`))}
            onFaceBook={(code) => faceBooking.start(code, 'AI_CHATBOT')}
          />
        ))}
        {busy && <p className="text-sm muted">{t('Trợ lý đang trả lời…', 'The assistant is replying…')}</p>}
        <div ref={endRef} />
      </div>
      {faceBooking.modal}

      <form
        className="sticky bottom-4 card p-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <input
          className="input flex-1 border-none"
          placeholder={t('Nhập câu hỏi…', 'Type a question…')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          aria-label={t('Câu hỏi cho trợ lý', 'Question for the assistant')}
          maxLength={1000}
        />
        <button className="btn btn-primary" disabled={busy || !input.trim()}>
          {t('Gửi', 'Send')}
        </button>
      </form>
    </div>
  )
}
