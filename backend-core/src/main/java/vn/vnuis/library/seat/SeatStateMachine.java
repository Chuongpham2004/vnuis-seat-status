package vn.vnuis.library.seat;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import vn.vnuis.library.config.CreditProperties;
import vn.vnuis.library.config.SeatProperties;
import vn.vnuis.library.credit.BookingRules;
import vn.vnuis.library.credit.BookingRules.Eligible;
import vn.vnuis.library.credit.CreditService;
import vn.vnuis.library.credit.CreditService.CreditChange;
import vn.vnuis.library.domain.Enums.BookingSource;
import vn.vnuis.library.domain.Enums.WaitlistStatus;
import vn.vnuis.library.domain.Reservation;
import vn.vnuis.library.domain.ReservationStatus;
import vn.vnuis.library.domain.SeatStatus;
import vn.vnuis.library.domain.WaitlistEntry;
import vn.vnuis.library.error.ApiException;
import vn.vnuis.library.realtime.SeatEventBroadcaster;
import vn.vnuis.library.repository.ReservationRepository;
import vn.vnuis.library.repository.SeatRepository;
import vn.vnuis.library.waitlist.WaitlistService;

/**
 * The 4-state seat machine (AVAILABLE / RESERVED / OCCUPIED / AWAY).
 *
 * <p>Every transition follows the same recipe:
 * <ol>
 *   <li>take the Redisson lock {@code lock:seat:booking:{seat}};</li>
 *   <li>re-read and validate the current state (handlers are idempotent - a late or
 *       duplicate timer event is simply ignored);</li>
 *   <li>commit the PostgreSQL change;</li>
 *   <li>update the Redis hash and timers, then broadcast over STOMP.</li>
 * </ol>
 * If the process dies between 3 and 4, {@link SeatStateBootstrapper} rebuilds Redis from PostgreSQL.
 */
@Service
public class SeatStateMachine {

    private static final Logger log = LoggerFactory.getLogger(SeatStateMachine.class);

    /** What a processed no-show did (null outcome = nothing to do). */
    private record NoShowOutcome(UUID userId, CreditChange change) {
    }

    private final SeatCatalog catalog;
    private final SeatStateStore store;
    private final SeatTimerService timers;
    private final SeatLockService locks;
    private final TransactionTemplate tx;
    private final SeatRepository seats;
    private final ReservationRepository reservations;
    private final BookingRules rules;
    private final CreditService credit;
    private final SeatEventBroadcaster broadcaster;
    private final SeatProperties props;
    private final CreditProperties creditProps;
    private final WaitlistService waitlist;

    public SeatStateMachine(SeatCatalog catalog, SeatStateStore store, SeatTimerService timers, SeatLockService locks,
                            TransactionTemplate tx, SeatRepository seats, ReservationRepository reservations,
                            BookingRules rules, CreditService credit, SeatEventBroadcaster broadcaster,
                            SeatProperties props, CreditProperties creditProps, WaitlistService waitlist) {
        this.catalog = catalog;
        this.store = store;
        this.timers = timers;
        this.locks = locks;
        this.tx = tx;
        this.seats = seats;
        this.reservations = reservations;
        this.rules = rules;
        this.credit = credit;
        this.broadcaster = broadcaster;
        this.props = props;
        this.creditProps = creditProps;
        this.waitlist = waitlist;
    }

    // =====================================================================
    // User commands
    // =====================================================================

    /**
     * AVAILABLE -> RESERVED. Losing a lock race means someone else is taking the seat: 409 immediately.
     * A seat on offer can only be booked by its invited student, which accepts the waitlist offer.
     */
    public Reservation reserve(UUID userId, String seatCode, BookingSource source) {
        if (source == BookingSource.WALK_IN || source == BookingSource.WAITLIST) {
            throw ApiException.badRequest("INVALID_SOURCE", "Source " + source + " is set by the server only");
        }
        SeatInfo seat = catalog.require(seatCode);
        UUID[] otherOffer = new UUID[1];
        Reservation booked = locks.withLock(seat.seatCode(), 0, () -> {
            SeatState state = store.require(seat.seatCode());
            if (state.status() != SeatStatus.AVAILABLE) {
                throw ApiException.conflict("SEAT_NOT_AVAILABLE",
                        "Seat " + seat.seatCode() + " is " + state.status());
            }
            Instant now = Instant.now();
            Instant expireAt = now.plus(props.reservationTtl());
            CreditChange[] probation = new CreditChange[1];
            WaitlistService.Closed[] waitEnd = new WaitlistService.Closed[1];
            Reservation saved = inTx(() -> {
                Eligible eligible = rules.requireCanBook(userId, now);
                probation[0] = eligible.probation();
                if (waitlist.invitedTo(seat.seatId()).filter(invited -> !invited.equals(userId)).isPresent()) {
                    throw ApiException.conflict("SEAT_OFFERED",
                            "Seat " + seat.seatCode() + " is being offered to a student on the waitlist");
                }
                waitEnd[0] = waitlist.closeForBooking(userId, seat.seatId(), now).orElse(null);
                boolean accepted = waitEnd[0] != null && waitEnd[0].fulfilled();
                setSeatRow(seat, state.status(), SeatStatus.RESERVED, null, now);
                return reservations.saveAndFlush(Reservation.pending(userId, seat.seatId(),
                        accepted ? BookingSource.WAITLIST : source, now, expireAt));
            });
            if (waitEnd[0] != null) {
                timers.cancelOffer(waitEnd[0].entryId());
                otherOffer[0] = waitEnd[0].fulfilled() ? null : waitEnd[0].offeredSeatId();
            }
            timers.startReservationExpiry(saved.getId(), seat.seatCode(), props.reservationTtl());
            publish(state.withStatus(SeatStatus.RESERVED, userId, saved.getId()));
            notifyCredit(probation[0]);
            broadcaster.notifyUser(userId, "RESERVATION_CREATED",
                    "Seat " + seat.seatCode() + " is held for you until " + expireAt,
                    data("reservationId", saved.getId(), "seatCode", seat.seatCode(), "expireAt", expireAt));
            log.info("RESERVED {} by {} via {} (reservation {})", seat.seatCode(), userId, saved.getBookingSource(), saved.getId());
            return saved;
        });
        releaseOffer(otherOffer[0], null); // after our own lock is gone: never hold two seat locks
        return booked;
    }

    /** Dual check-in: RESERVED -> OCCUPIED only if the QR token matches AND the sensor sees someone. */
    public Reservation checkIn(UUID userId, UUID reservationId, String qrCodeToken) {
        SeatInfo seat = catalog.requireById(ownedReservation(userId, reservationId).getSeatId());
        return locks.withLock(seat.seatCode(), props.lockWaitMillis(), () -> {
            Instant now = Instant.now();
            Reservation current = reservations.findById(reservationId).orElseThrow();
            if (current.getStatus() == ReservationStatus.EXPIRED_NO_SHOW
                    || (current.getStatus() == ReservationStatus.PENDING && current.getExpireAt().isBefore(now))) {
                throw ApiException.gone("RESERVATION_EXPIRED", "The 15-minute check-in window has passed");
            }
            if (current.getStatus() != ReservationStatus.PENDING) {
                throw ApiException.conflict("INVALID_RESERVATION_STATE", "Reservation is " + current.getStatus());
            }
            if (!constantTimeEquals(seat.qrCodeToken(), qrCodeToken)) {
                throw ApiException.badRequest("INVALID_QR_CODE", "This QR code does not belong to seat " + seat.seatCode());
            }
            SeatState state = store.require(seat.seatCode());
            if (!state.physicalOccupied()) {
                throw ApiException.conflict("NO_PHYSICAL_PRESENCE",
                        "The seat sensor does not detect anyone yet. Sit down and scan again.");
            }
            Reservation saved = inTx(() -> {
                Reservation r = reservations.findById(reservationId).orElseThrow();
                r.setStatus(ReservationStatus.ACTIVE);
                r.setCheckInAt(now);
                setSeatRow(seat, state.status(), SeatStatus.OCCUPIED, null, now);
                return r;
            });
            timers.cancelReservationExpiry(reservationId);
            timers.cancelAwayPending(seat.seatCode());
            publish(state.withStatus(SeatStatus.OCCUPIED, userId, reservationId));
            broadcaster.notifyUser(userId, "CHECKED_IN", "Checked in at seat " + seat.seatCode(),
                    data("reservationId", reservationId, "seatCode", seat.seatCode()));
            log.info("OCCUPIED {} - dual check-in by {}", seat.seatCode(), userId);
            return saved;
        });
    }

    /** OCCUPIED/AWAY -> AVAILABLE, +2 credit when the booking was checked in on time. */
    public Reservation checkOut(UUID userId, UUID reservationId) {
        SeatInfo seat = catalog.requireById(ownedReservation(userId, reservationId).getSeatId());
        return locks.withLock(seat.seatCode(), props.lockWaitMillis(), () -> {
            Reservation current = reservations.findById(reservationId).orElseThrow();
            if (current.getStatus() != ReservationStatus.ACTIVE) {
                throw ApiException.conflict("INVALID_RESERVATION_STATE",
                        "Only an active (checked-in) reservation can be checked out; this one is " + current.getStatus());
            }
            SeatState state = store.require(seat.seatCode());
            Instant now = Instant.now();
            CreditChange[] change = new CreditChange[1];
            Reservation saved = inTx(() -> {
                Reservation r = reservations.findById(reservationId).orElseThrow();
                r.setStatus(ReservationStatus.COMPLETED);
                r.setCheckOutAt(now);
                setSeatRow(seat, state.status(), SeatStatus.AVAILABLE, null, now);
                if (r.wasCheckedInOnTime()) {
                    change[0] = credit.apply(userId, creditProps.onTimeReward(), CreditService.REASON_ON_TIME, r.getId());
                }
                return r;
            });
            timers.cancelSeatTimers(seat.seatCode());
            SeatState released = state.withStatus(SeatStatus.AVAILABLE, null, null);
            publish(released);
            onSeatReleased(released);
            broadcaster.notifyUser(userId, "CHECKED_OUT", "Checked out of seat " + seat.seatCode(),
                    data("reservationId", reservationId, "seatCode", seat.seatCode()));
            notifyCredit(change[0]);
            log.info("AVAILABLE {} - checked out by {}", seat.seatCode(), userId);
            return saved;
        });
    }

    /** RESERVED -> AVAILABLE before check-in, no penalty. */
    public Reservation cancel(UUID userId, UUID reservationId) {
        SeatInfo seat = catalog.requireById(ownedReservation(userId, reservationId).getSeatId());
        return locks.withLock(seat.seatCode(), props.lockWaitMillis(), () -> {
            Reservation current = reservations.findById(reservationId).orElseThrow();
            if (current.getStatus() != ReservationStatus.PENDING) {
                throw ApiException.conflict("INVALID_RESERVATION_STATE",
                        "Only a pending reservation can be cancelled; this one is " + current.getStatus());
            }
            SeatState state = store.require(seat.seatCode());
            Instant now = Instant.now();
            Reservation saved = inTx(() -> {
                Reservation r = reservations.findById(reservationId).orElseThrow();
                r.setStatus(ReservationStatus.CANCELLED);
                r.setCheckOutAt(now);
                setSeatRow(seat, state.status(), SeatStatus.AVAILABLE, null, now);
                return r;
            });
            timers.cancelReservationExpiry(reservationId);
            SeatState released = state.withStatus(SeatStatus.AVAILABLE, null, null);
            publish(released);
            onSeatReleased(released);
            log.info("AVAILABLE {} - reservation {} cancelled", seat.seatCode(), reservationId);
            return saved;
        });
    }

    /** Admin/ops: put any seat back to AVAILABLE and close its open reservation. */
    public void forceRelease(String seatCode) {
        SeatInfo seat = catalog.require(seatCode);
        locks.withLock(seat.seatCode(), props.lockWaitMillis(), () -> {
            SeatState state = store.require(seat.seatCode());
            Instant now = Instant.now();
            Optional<UUID> closed = inTx(() -> {
                Optional<Reservation> open = reservations.findFirstBySeatIdAndStatusIn(seat.seatId(), ReservationStatus.OPEN);
                open.ifPresent(r -> {
                    r.setStatus(ReservationStatus.CANCELLED);
                    r.setCheckOutAt(now);
                });
                waitlist.withdrawOffer(seat.seatId()).map(WaitlistEntry::getId).ifPresent(timers::cancelOffer);
                seats.updateStatus(seat.seatId(), SeatStatus.AVAILABLE, null, now);
                return open.map(Reservation::getId);
            });
            closed.ifPresent(timers::cancelReservationExpiry);
            timers.cancelSeatTimers(seat.seatCode());
            SeatState released = state.withStatus(SeatStatus.AVAILABLE, null, null);
            publish(released);
            onSeatReleased(released);
            broadcaster.notifyUser(state.currentUserUuid(), "SEAT_RELEASED_BY_ADMIN",
                    "Seat " + seat.seatCode() + " was released by the library staff", data("seatCode", seat.seatCode()));
            log.info("AVAILABLE {} - force released by admin", seat.seatCode());
        });
    }

    // =====================================================================
    // Sensor events (MQTT)
    // =====================================================================

    /**
     * New debounced sensor reading. Sensor facts are written straight to Redis; the
     * matching grace timer is started/cancelled, and AWAY -> OCCUPIED happens immediately.
     */
    public void onPresence(String seatCode, boolean present, Double distanceCm) {
        Optional<SeatState> current = store.find(seatCode);
        if (current.isEmpty()) {
            log.warn("Telemetry for unknown/uninitialised seat {}", seatCode);
            return;
        }
        boolean changed = current.get().physicalOccupied() != present;
        store.updatePhysical(seatCode, present, distanceCm);
        SeatState state = current.get().withPhysical(present, distanceCm);

        switch (state.status()) {
            case AVAILABLE -> {
                if (present) {
                    timers.startWalkinIfAbsent(seatCode, props.walkinGrace());
                } else {
                    timers.cancelWalkin(seatCode);
                }
            }
            case OCCUPIED -> {
                if (present) {
                    timers.cancelAwayPending(seatCode);
                } else {
                    timers.startAwayPendingIfAbsent(seatCode, props.awayGrace());
                }
            }
            case AWAY -> {
                if (present) {
                    returnFromAway(seatCode);
                    return; // returnFromAway broadcasts
                }
            }
            case RESERVED -> {
                // Waiting for the QR scan; presence is only recorded.
            }
        }
        if (changed) {
            broadcaster.seatChanged(state);
            if (!present) {
                // Typical check-out: the seat is released while its student still sits on it, then they leave.
                offerSeat(seatCode);
            }
        }
    }

    /** AWAY -> OCCUPIED when the student comes back within the away window. */
    void returnFromAway(String seatCode) {
        SeatInfo seat = catalog.require(seatCode);
        locks.withLock(seatCode, props.lockWaitMillis(), () -> {
            SeatState state = store.require(seatCode);
            if (state.status() != SeatStatus.AWAY || !state.physicalOccupied()) {
                return;
            }
            Instant now = Instant.now();
            inTx(() -> setSeatRow(seat, SeatStatus.AWAY, SeatStatus.OCCUPIED, null, now));
            timers.cancelAway(seatCode);
            publish(state.withStatus(SeatStatus.OCCUPIED));
            broadcaster.notifyUser(state.currentUserUuid(), "RETURNED", "Welcome back to seat " + seatCode,
                    data("seatCode", seatCode));
            log.info("OCCUPIED {} - returned from AWAY", seatCode);
        });
    }

    // =====================================================================
    // Timer events (Redis key expiry / reconciliation)
    // =====================================================================

    /** Walk-in grace elapsed: AVAILABLE + presence still detected -> OCCUPIED (anonymous WALK_IN). */
    public void onWalkinTimer(String seatCode) {
        SeatInfo seat = catalog.require(seatCode);
        locks.withLock(seatCode, props.lockWaitMillis(), () -> {
            SeatState state = store.require(seatCode);
            if (state.status() != SeatStatus.AVAILABLE || !state.physicalOccupied()) {
                return;
            }
            Instant now = Instant.now();
            Reservation walkIn;
            WaitlistEntry[] displaced = new WaitlistEntry[1];
            try {
                walkIn = inTx(() -> {
                    displaced[0] = waitlist.withdrawOffer(seat.seatId()).orElse(null);
                    setSeatRow(seat, SeatStatus.AVAILABLE, SeatStatus.OCCUPIED, null, now);
                    return reservations.saveAndFlush(Reservation.walkIn(seat.seatId(), now));
                });
            } catch (ApiException e) {
                log.warn("Walk-in on {} skipped: {}", seatCode, e.getMessage());
                return;
            }
            publish(state.withStatus(SeatStatus.OCCUPIED, null, walkIn.getId()));
            notifyOfferLost(displaced[0], seatCode);
            log.info("OCCUPIED {} - walk-in detected (reservation {})", seatCode, walkIn.getId());
        });
    }

    /** Absence grace elapsed: OCCUPIED + still nobody -> AWAY and start the 30-min away timer. */
    public void onAwayPendingTimer(String seatCode) {
        markAway(seatCode, false);
    }

    /**
     * The seat's sensor went OFFLINE (Last Will, or found offline at startup). Presence can no
     * longer be observed, so it is treated as "nobody there": an OCCUPIED seat goes AWAY at once and
     * the normal 30-min away timer releases it unless the device comes back and sees the student.
     * Without this, a dead sensor would freeze its seat in OCCUPIED forever.
     */
    public void onDeviceOffline(String seatCode) {
        if (store.find(seatCode).isEmpty()) {
            return;
        }
        store.updatePhysical(seatCode, false, null);
        timers.cancelWalkin(seatCode);
        timers.cancelAwayPending(seatCode);
        markAway(seatCode, true);
        withdrawOffer(seatCode); // nobody can check in without the sensor
    }

    private void markAway(String seatCode, boolean deviceOffline) {
        SeatInfo seat = catalog.require(seatCode);
        locks.withLock(seatCode, props.lockWaitMillis(), () -> {
            SeatState state = store.require(seatCode);
            if (state.status() != SeatStatus.OCCUPIED || state.physicalOccupied()) {
                return;
            }
            Instant now = Instant.now();
            inTx(() -> setSeatRow(seat, SeatStatus.OCCUPIED, SeatStatus.AWAY, now, now));
            timers.startAway(seatCode, props.awayTtl());
            publish(state.withStatus(SeatStatus.AWAY));
            Instant deadline = now.plus(props.awayTtl());
            broadcaster.notifyUser(state.currentUserUuid(), "AWAY_STARTED", deviceOffline
                            ? "The sensor of seat " + seatCode + " went offline, so the seat is marked away. It will be "
                              + "released at " + deadline + " unless the sensor sees you again."
                            : "You left seat " + seatCode + ". It will be released at " + deadline + " unless you return.",
                    data("seatCode", seatCode, "releaseAt", deadline, "reason", deviceOffline ? "DEVICE_OFFLINE" : "ABSENT"));
            log.info("AWAY {} - release at {}{}", seatCode, deadline, deviceOffline ? " (device offline)" : "");
        });
    }

    /** Away window elapsed: AWAY -> AVAILABLE, reservation AUTO_RELEASED_AWAY. */
    public void onAwayTimer(String seatCode) {
        SeatInfo seat = catalog.require(seatCode);
        locks.withLock(seatCode, props.lockWaitMillis(), () -> {
            SeatState state = store.require(seatCode);
            if (state.status() != SeatStatus.AWAY) {
                return;
            }
            if (timers.awayExists(seatCode)) {
                return; // reconciliation ran early; the TTL key will fire on its own
            }
            Instant now = Instant.now();
            Optional<Reservation> released = inTx(() -> {
                Optional<Reservation> open = reservations.findFirstBySeatIdAndStatusIn(seat.seatId(), ReservationStatus.OPEN);
                open.ifPresent(r -> {
                    r.setStatus(ReservationStatus.AUTO_RELEASED_AWAY);
                    r.setCheckOutAt(now);
                });
                setSeatRow(seat, SeatStatus.AWAY, SeatStatus.AVAILABLE, null, now);
                return open;
            });
            timers.cancelSeatTimers(seatCode);
            SeatState next = state.withStatus(SeatStatus.AVAILABLE, null, null);
            publish(next);
            onSeatReleased(next);
            broadcaster.notifyUser(state.currentUserUuid(), "AUTO_RELEASED",
                    "Seat " + seatCode + " was released because you were away too long",
                    data("seatCode", seatCode, "reservationId", released.map(Reservation::getId).orElse(null)));
            log.info("AVAILABLE {} - auto-released after AWAY timeout", seatCode);
        });
    }

    /** 15-min no-show: RESERVED -> AVAILABLE, reservation EXPIRED_NO_SHOW, -10 credit (+3-day ban below 60). */
    public void onReservationExpired(UUID reservationId) {
        Optional<Reservation> found = reservations.findById(reservationId);
        if (found.isEmpty() || found.get().getStatus() != ReservationStatus.PENDING) {
            return;
        }
        SeatInfo seat = catalog.requireById(found.get().getSeatId());
        locks.withLock(seat.seatCode(), props.lockWaitMillis(), () -> {
            Instant now = Instant.now();
            NoShowOutcome outcome = inTx(() -> {
                Reservation r = reservations.findById(reservationId).orElseThrow();
                if (r.getStatus() != ReservationStatus.PENDING || r.getExpireAt().isAfter(now.plusSeconds(1))) {
                    return null; // already handled by a concurrent event, or a stale timer
                }
                r.setStatus(ReservationStatus.EXPIRED_NO_SHOW);
                setSeatRow(seat, SeatStatus.RESERVED, SeatStatus.AVAILABLE, null, now);
                CreditChange c = r.getUserId() == null ? null
                        : credit.apply(r.getUserId(), -creditProps.noShowPenalty(), CreditService.REASON_NO_SHOW, r.getId());
                return new NoShowOutcome(r.getUserId(), c);
            });
            if (outcome == null) {
                return;
            }
            CreditChange change = outcome.change();
            timers.cancelReservationExpiry(reservationId);
            SeatState state = store.require(seat.seatCode());
            SeatState next = state.withStatus(SeatStatus.AVAILABLE, null, null);
            publish(next);
            onSeatReleased(next);
            broadcaster.notifyUser(outcome.userId(), "RESERVATION_EXPIRED",
                    "You did not check in at seat " + seat.seatCode() + " in time",
                    data("reservationId", reservationId, "seatCode", seat.seatCode()));
            notifyCredit(change);
            log.info("AVAILABLE {} - reservation {} EXPIRED_NO_SHOW{}", seat.seatCode(), reservationId,
                    change == null ? "" : " (credit " + change.appliedDelta() + " -> " + change.balance()
                            + (change.banStarted() ? ", banned until " + change.bannedUntil() : "") + ")");
        });
    }

    // =====================================================================
    // Waitlist offers (the seat stays AVAILABLE, held by offeredUntil + the OFFERED row)
    // =====================================================================

    /** The invited student did not answer in time: next student, or everybody. */
    public void onWaitlistOfferExpired(UUID entryId) {
        Optional<WaitlistEntry> missed = inTx(() -> waitlist.missOffer(entryId, Instant.now()));
        if (missed.isEmpty()) {
            return;
        }
        WaitlistEntry entry = missed.get();
        timers.cancelOffer(entryId);
        boolean out = entry.getStatus() != WaitlistStatus.WAITING;
        broadcaster.notifyUser(entry.getUserId(), "WAITLIST_OFFER_EXPIRED", out
                        ? "You missed your last seat offer and left the waitlist"
                        : "You missed a seat offer and moved to the back of the waitlist",
                data("entryId", entryId, "stillWaiting", !out));
        log.info("Waitlist entry {} missed its offer ({} so far){}", entryId, entry.getMissedOffers(), out ? ", closed" : "");
        releaseOffer(entry.getLastOfferedSeatId(), entry.getUserId());
    }

    public void leaveWaitlist(UUID userId) {
        waitlist.leave(userId).ifPresent(closed -> {
            timers.cancelOffer(closed.entryId());
            releaseOffer(closed.offeredSeatId(), null);
        });
    }

    /** Safety net: offers every free seat somebody waits for (missed events, sensors back online, ended bans). */
    public void offerFreeSeats() {
        for (SeatState s : store.findAll(catalog.all().stream().map(SeatInfo::seatCode).toList()).values()) {
            if (s.isFree()) {
                offerSeat(s.seatCode());
            }
        }
    }

    /** Offers the seat if it is free and somebody waits for one like it. */
    private void offerSeat(String seatCode) {
        SeatInfo seat = catalog.require(seatCode);
        if (waitlist.someoneWaitsFor(seat)) {
            locks.withLock(seatCode, props.lockWaitMillis(), () -> offerNext(seat, store.require(seatCode), null));
        }
    }

    /** Ends the hold of an offer that is already closed in PostgreSQL and passes the seat on. */
    private void releaseOffer(UUID seatId, UUID skipUserId) {
        if (seatId == null) {
            return;
        }
        SeatInfo seat = catalog.requireById(seatId);
        locks.withLock(seat.seatCode(), props.lockWaitMillis(), () -> {
            SeatState state = store.require(seat.seatCode());
            if (state.offeredUntil() == null || waitlist.invitedTo(seatId).isPresent()) {
                return; // booked or offered again meanwhile
            }
            SeatState open = state.withOffer(null);
            publish(open);
            offerNext(seat, open, skipUserId);
        });
    }

    private void withdrawOffer(String seatCode) {
        SeatInfo seat = catalog.require(seatCode);
        if (waitlist.invitedTo(seat.seatId()).isEmpty()) {
            return;
        }
        locks.withLock(seatCode, props.lockWaitMillis(), () -> {
            Optional<WaitlistEntry> entry = inTx(() -> waitlist.withdrawOffer(seat.seatId()));
            if (entry.isPresent()) {
                publish(store.require(seatCode).withOffer(null));
                notifyOfferLost(entry.get(), seatCode);
            }
        });
    }

    /** Caller holds the seat lock. */
    private void offerNext(SeatInfo seat, SeatState state, UUID skipUserId) {
        if (!state.isFree()) {
            return;
        }
        Instant now = Instant.now();
        inTx(() -> waitlist.offerNext(seat, skipUserId, now)).ifPresent(entry -> {
            Instant until = entry.getOfferExpiresAt();
            timers.startOffer(entry.getId(), seat.seatCode(), Duration.between(now, until));
            publish(state.withOffer(until));
            broadcaster.notifyUser(entry.getUserId(), "WAITLIST_OFFER",
                    "Seat " + seat.seatCode() + " is free and held for you until " + until,
                    data("entryId", entry.getId(), "seatCode", seat.seatCode(), "offerExpiresAt", until));
            log.info("Seat {} offered to {} until {}", seat.seatCode(), entry.getUserId(), until);
        });
    }

    private void notifyOfferLost(WaitlistEntry entry, String seatCode) {
        if (entry == null) {
            return;
        }
        timers.cancelOffer(entry.getId());
        broadcaster.notifyUser(entry.getUserId(), "WAITLIST_OFFER_LOST",
                "Seat " + seatCode + " is no longer available; you keep your place in the waitlist",
                data("entryId", entry.getId(), "seatCode", seatCode));
    }

    // =====================================================================
    // Helpers
    // =====================================================================

    private Reservation ownedReservation(UUID userId, UUID reservationId) {
        return reservations.findById(reservationId)
                .filter(r -> userId.equals(r.getUserId()))
                .orElseThrow(() -> ApiException.notFound("RESERVATION_NOT_FOUND", "Reservation not found"));
    }

    private void setSeatRow(SeatInfo seat, SeatStatus from, SeatStatus to, Instant awaySince, Instant now) {
        if (!from.canTransitionTo(to)) {
            throw new IllegalStateException("Illegal seat transition " + from + " -> " + to + " on " + seat.seatCode());
        }
        seats.updateStatus(seat.seatId(), to, awaySince, now);
    }

    private void publish(SeatState next) {
        store.save(next);
        broadcaster.seatChanged(next);
    }

    /**
     * Still inside the seat lock, so nobody can slip in between the release and the offer. A seat that
     * still detects someone starts the walk-in grace period instead, and is offered when they leave.
     */
    private void onSeatReleased(SeatState state) {
        if (state.physicalOccupied()) {
            timers.startWalkinIfAbsent(state.seatCode(), props.walkinGrace());
        } else {
            offerNext(catalog.require(state.seatCode()), state, null);
        }
    }

    private void notifyCredit(CreditChange change) {
        if (change == null) {
            return;
        }
        String message = "Credit " + (change.appliedDelta() >= 0 ? "+" : "") + change.appliedDelta()
                + " (" + change.reason() + "), balance " + change.balance()
                + (change.banStarted() ? ". Advance booking suspended until " + change.bannedUntil() : "");
        broadcaster.notifyUser(change.userId(), "CREDIT_CHANGED", message, change);
    }

    /** Runs {@code work} in a transaction and maps the partial-unique-index violations to 409s. */
    private <T> T inTx(Supplier<T> work) {
        try {
            return tx.execute(status -> work.get());
        } catch (DataIntegrityViolationException e) {
            String msg = String.valueOf(e.getMostSpecificCause().getMessage());
            if (msg.contains("ux_reservations_user_open")) {
                throw ApiException.conflict("USER_HAS_ACTIVE_RESERVATION", "You already have an open reservation");
            }
            if (msg.contains("ux_reservations_seat_open")) {
                throw ApiException.conflict("SEAT_NOT_AVAILABLE", "Seat already has an open reservation");
            }
            throw e;
        }
    }

    private void inTx(Runnable work) {
        inTx(() -> {
            work.run();
            return null;
        });
    }

    private static boolean constantTimeEquals(String expected, String given) {
        if (given == null) {
            return false;
        }
        return MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), given.trim().getBytes(StandardCharsets.UTF_8));
    }

    private static Map<String, Object> data(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            m.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return m;
    }
}
