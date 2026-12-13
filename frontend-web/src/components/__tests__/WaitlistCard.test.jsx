import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../auth/AuthContext'
import { api } from '../../lib/api'
import { mergeSeat } from '../../lib/seats'
import { ToastProvider } from '../Toasts'
import { WaitlistEntryCard } from '../WaitlistCard'

const offer = (ms) => ({
  id: 'w1',
  status: 'OFFERED',
  offeredSeatCode: 'A-02',
  offerExpiresAt: new Date(Date.now() + ms).toISOString(),
  joinedAt: new Date().toISOString(),
  missedOffers: 0,
})

const renderCard = (props) =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <ToastProvider>
          <WaitlistEntryCard {...props} />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  )

describe('WaitlistEntryCard', () => {
  afterEach(() => vi.restoreAllMocks())

  it('counts down an offer and accepts it through the normal booking', async () => {
    vi.spyOn(api, 'faceStatus').mockResolvedValue({ requiredForBooking: false })
    vi.spyOn(api, 'reserve').mockResolvedValue({ id: 'r1', seatCode: 'A-02' })
    const onBooked = vi.fn()
    renderCard({ entry: offer(45_000), onBooked })
    expect(screen.getByText(/^00:4[45]$/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Nhận ghế A-02' }))
    expect(api.reserve).toHaveBeenCalledWith('A-02', 'APP_MAP', undefined)
    expect(onBooked).toHaveBeenCalled()
  })

  it('cannot accept an offer that has run out', () => {
    renderCard({ entry: offer(-1000) })
    expect(screen.getByRole('button', { name: 'Nhận ghế A-02' })).toBeDisabled()
  })

  it('leaves the queue', async () => {
    vi.spyOn(api, 'leaveWaitlist').mockResolvedValue(null)
    const onChange = vi.fn()
    renderCard({ entry: { ...offer(0), status: 'WAITING', position: 1, waitingTotal: 3 }, onChange })
    await userEvent.click(screen.getByRole('button', { name: 'Rời hàng chờ' }))
    expect(onChange).toHaveBeenCalled()
  })
})

it('clears a finished offer although the message simply omits it', () => {
  const before = { 'A-02': { seatCode: 'A-02', status: 'AVAILABLE', offeredUntil: '2026-12-13T03:00:00Z' } }
  expect(mergeSeat(before, { seatCode: 'A-02', status: 'AVAILABLE' })['A-02'].offeredUntil).toBeUndefined()
})
