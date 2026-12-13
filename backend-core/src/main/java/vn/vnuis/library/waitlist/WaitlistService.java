package vn.vnuis.library.waitlist;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import vn.vnuis.library.config.CreditProperties;
import vn.vnuis.library.config.WaitlistProperties;
import vn.vnuis.library.credit.BookingRules;
import vn.vnuis.library.domain.Enums.SeatType;
import vn.vnuis.library.domain.Enums.WaitlistStatus;
import vn.vnuis.library.domain.User;
import vn.vnuis.library.domain.WaitlistEntry;
import vn.vnuis.library.error.ApiException;
import vn.vnuis.library.face.FaceVerificationService;
import vn.vnuis.library.repository.WaitlistRepository;
import vn.vnuis.library.seat.SeatCatalog;
import vn.vnuis.library.seat.SeatInfo;
import vn.vnuis.library.seat.SeatState;
import vn.vnuis.library.seat.SeatStateStore;
import vn.vnuis.library.web.dto.Dtos.JoinWaitlistRequest;
import vn.vnuis.library.web.dto.Dtos.WaitlistView;

/**
 * The queue itself (PostgreSQL only). {@link vn.vnuis.library.seat.SeatStateMachine} decides when a
 * seat is offered and owns everything that needs the seat lock, Redis timers or notifications;
 * the MANDATORY methods below run inside its transactions.
 */
@Service
public class WaitlistService {

    static final Set<WaitlistStatus> OPEN = Set.of(WaitlistStatus.WAITING, WaitlistStatus.OFFERED);
    private static final UUID NOBODY = new UUID(0, 0);

    private final WaitlistRepository entries;
    private final SeatCatalog catalog;
    private final SeatStateStore store;
    private final BookingRules rules;
    private final FaceVerificationService faces;
    private final WaitlistProperties props;
    private final CreditProperties creditProps;

    public WaitlistService(WaitlistRepository entries, SeatCatalog catalog, SeatStateStore store, BookingRules rules,
                           FaceVerificationService faces, WaitlistProperties props, CreditProperties creditProps) {
        this.entries = entries;
        this.catalog = catalog;
        this.store = store;
        this.rules = rules;
        this.faces = faces;
        this.props = props;
        this.creditProps = creditProps;
    }

    // ------------------------------------------------------------------ student commands

    @Transactional
    public WaitlistView join(UUID userId, JoinWaitlistRequest request) {
        Instant now = Instant.now();
        String zone = request.zoneCode() == null || request.zoneCode().isBlank() ? null
                : catalog.zone(request.zoneCode().trim())
                        .orElseThrow(() -> ApiException.notFound("ZONE_NOT_FOUND",
                                "Zone " + request.zoneCode() + " does not exist"))
                        .code();
        Boolean quiet = Boolean.TRUE.equals(request.quietZone()) ? true : null;
        Boolean power = Boolean.TRUE.equals(request.powerOutlet()) ? true : null;

        User user = rules.requireCanBook(userId, now).user();
        if (entries.findFirstByUserIdAndStatusIn(userId, OPEN).isPresent()) {
            throw ApiException.conflict("ALREADY_WAITING", "You are already on the waitlist");
        }
        // The offer window is too short to enrol a face in.
        FaceVerificationService.Status face = faces.status(userId);
        if (face.requiredForBooking() && !face.enrolled()) {
            throw ApiException.conflict("FACE_NOT_ENROLLED", "Enrol your face before joining the waitlist");
        }
        WaitlistEntry entry = new WaitlistEntry(userId, zone, quiet, power, request.seatType(), now,
                now.minus(creditHeadStart(user.getCreditScore())));
        List<SeatInfo> suitable = catalog.all().stream().filter(s -> matches(entry, s)).toList();
        if (suitable.isEmpty()) {
            throw ApiException.badRequest("NO_SUCH_SEAT", "No seat in the library meets these criteria");
        }
        store.findAll(suitable.stream().map(SeatInfo::seatCode).toList()).values().stream()
                .filter(SeatState::isFree).findFirst().ifPresent(free -> {
                    throw ApiException.conflict("MATCHING_SEAT_AVAILABLE",
                            "Seat " + free.seatCode() + " is free, book it directly");
                });
        return view(entries.saveAndFlush(entry));
    }

    @Transactional(readOnly = true)
    public Optional<WaitlistView> current(UUID userId) {
        return entries.findFirstByUserIdAndStatusIn(userId, OPEN).map(this::view);
    }

    // ------------------------------------------------------------------ used by the seat state machine

    /** Cheap pre-check without the seat lock. */
    public boolean someoneWaitsFor(SeatInfo seat) {
        return entries.findByStatus(WaitlistStatus.WAITING).stream().anyMatch(e -> matches(e, seat));
    }

    public Optional<WaitlistEntry> find(UUID entryId) {
        return entries.findById(entryId);
    }

    public List<WaitlistEntry> openOffers() {
        return entries.findByStatus(WaitlistStatus.OFFERED);
    }

    /** The student a seat is on offer to. */
    public Optional<UUID> invitedTo(UUID seatId) {
        return entries.findUserBySeatAndStatus(seatId, WaitlistStatus.OFFERED);
    }

    public List<WaitlistEntry> overdueOffers(Instant cutoff) {
        return entries.findByStatusAndOfferExpiresAtBefore(WaitlistStatus.OFFERED, cutoff);
    }

    /** Offers {@code seat} to the first suitable student. {@code skipUserId} (nullable) just ignored this seat. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<WaitlistEntry> offerNext(SeatInfo seat, UUID skipUserId, Instant now) {
        return entries.lockNextFor(seat.zoneCode(), seat.quietZone(), seat.hasPowerOutlet(), seat.seatType().name(),
                        creditProps.minToBook(), now, skipUserId == null ? NOBODY : skipUserId)
                .map(e -> {
                    e.offer(seat.seatId(), now.plus(props.offerTtl()));
                    return entries.saveAndFlush(e);
                });
    }

    /** The offer window passed. Empty when the offer was answered or withdrawn meanwhile. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<WaitlistEntry> missOffer(UUID entryId, Instant now) {
        return entries.lockByIdAndStatus(entryId, WaitlistStatus.OFFERED)
                .filter(e -> !e.getOfferExpiresAt().isAfter(now.plusSeconds(1)))
                .map(e -> {
                    e.missOffer(now, props.maxMissedOffers());
                    return entries.saveAndFlush(e);
                });
    }

    /** The seat is gone (walk-in, dead sensor): its invited student returns to the same place in the queue. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<WaitlistEntry> withdrawOffer(UUID seatId) {
        return entries.lockBySeatAndStatus(seatId, WaitlistStatus.OFFERED)
                .map(e -> {
                    e.requeue();
                    return entries.saveAndFlush(e);
                });
    }

    /** What ended when a student booked or left: the entry, and the seat that was on offer to them (nullable). */
    public record Closed(UUID entryId, boolean fulfilled, UUID offeredSeatId) {
    }

    /** The student booked {@code bookedSeatId}: FULFILLED if that was their offer, otherwise CANCELLED. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<Closed> closeForBooking(UUID userId, UUID bookedSeatId, Instant now) {
        return close(userId, bookedSeatId, now);
    }

    @Transactional
    public Optional<Closed> leave(UUID userId) {
        return close(userId, null, Instant.now());
    }

    private Optional<Closed> close(UUID userId, UUID bookedSeatId, Instant now) {
        return entries.lockByUserAndStatusIn(userId, OPEN)
                .map(e -> {
                    UUID offered = e.getOfferedSeatId();
                    boolean fulfilled = offered != null && offered.equals(bookedSeatId);
                    e.close(fulfilled ? WaitlistStatus.FULFILLED : WaitlistStatus.CANCELLED, now);
                    entries.saveAndFlush(e);
                    return new Closed(e.getId(), fulfilled, offered);
                });
    }

    /** Closes entries that have waited longer than {@code max-wait}. */
    @Transactional
    public List<WaitlistEntry> closeStale(Instant now) {
        List<WaitlistEntry> stale = entries.lockByStatusAndJoinedBefore(WaitlistStatus.WAITING, now.minus(props.maxWait()));
        stale.forEach(e -> e.close(WaitlistStatus.EXPIRED, now));
        return stale;
    }

    // ------------------------------------------------------------------ helpers

    static boolean matches(WaitlistEntry e, SeatInfo s) {
        return (e.getZoneCode() == null || e.getZoneCode().equals(s.zoneCode()))
                && (!Boolean.TRUE.equals(e.getQuietZone()) || s.quietZone())
                && (!Boolean.TRUE.equals(e.getPowerOutlet()) || s.hasPowerOutlet())
                && (e.getSeatType() == null || e.getSeatType() == s.seatType());
    }

    /** Linear: nothing at the booking minimum, {@code credit-bonus-seconds} at the maximum score. */
    Duration creditHeadStart(int score) {
        int range = creditProps.maxScore() - creditProps.minToBook();
        double share = range <= 0 ? 0 : Math.clamp((score - creditProps.minToBook()) / (double) range, 0.0, 1.0);
        return Duration.ofSeconds(Math.round(share * props.creditBonusSeconds()));
    }

    private WaitlistView view(WaitlistEntry e) {
        boolean waiting = e.getStatus() == WaitlistStatus.WAITING;
        SeatType type = e.getSeatType();
        return new WaitlistView(e.getId(), e.getStatus(), e.getZoneCode(), e.getQuietZone(), e.getPowerOutlet(), type,
                e.getJoinedAt(),
                waiting ? entries.countByStatusAndPriorityAtBefore(WaitlistStatus.WAITING, e.getPriorityAt()) + 1 : null,
                entries.countByStatus(WaitlistStatus.WAITING),
                e.getOfferedSeatId() == null ? null : catalog.requireById(e.getOfferedSeatId()).seatCode(),
                e.getOfferExpiresAt(), e.getMissedOffers());
    }
}
