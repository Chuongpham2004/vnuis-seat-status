package vn.vnuis.library.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.time.Instant;
import java.util.UUID;
import vn.vnuis.library.domain.Enums.SeatType;
import vn.vnuis.library.domain.Enums.WaitlistStatus;

/** One student waiting for a seat. Criteria left null mean "any". */
@Entity
@Table(name = "waitlist_entries")
public class WaitlistEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "zone_code")
    private String zoneCode;

    @Column(name = "quiet_zone")
    private Boolean quietZone;

    @Column(name = "power_outlet")
    private Boolean powerOutlet;

    @Enumerated(EnumType.STRING)
    @Column(name = "seat_type")
    private SeatType seatType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private WaitlistStatus status;

    @Column(name = "joined_at", nullable = false)
    private Instant joinedAt;

    @Column(name = "priority_at", nullable = false)
    private Instant priorityAt;

    @Column(name = "offered_seat_id")
    private UUID offeredSeatId;

    @Column(name = "offer_expires_at")
    private Instant offerExpiresAt;

    @Column(name = "missed_offers", nullable = false)
    private int missedOffers;

    @Column(name = "closed_at")
    private Instant closedAt;

    /** The seat of the offer that just ended; not stored. */
    @Transient
    private UUID lastOfferedSeatId;

    protected WaitlistEntry() {
    }

    public WaitlistEntry(UUID userId, String zoneCode, Boolean quietZone, Boolean powerOutlet, SeatType seatType,
                         Instant joinedAt, Instant priorityAt) {
        this.userId = userId;
        this.zoneCode = zoneCode;
        this.quietZone = quietZone;
        this.powerOutlet = powerOutlet;
        this.seatType = seatType;
        this.status = WaitlistStatus.WAITING;
        this.joinedAt = joinedAt;
        this.priorityAt = priorityAt;
    }

    public void offer(UUID seatId, Instant expiresAt) {
        this.status = WaitlistStatus.OFFERED;
        this.offeredSeatId = seatId;
        this.offerExpiresAt = expiresAt;
    }

    /** Back to the same place in the queue: the student did nothing wrong. */
    public void requeue() {
        this.status = WaitlistStatus.WAITING;
        this.offeredSeatId = null;
        this.offerExpiresAt = null;
    }

    /** An unanswered offer: to the back of the queue, or out after {@code maxMissed}. */
    public void missOffer(Instant now, int maxMissed) {
        lastOfferedSeatId = offeredSeatId;
        missedOffers++;
        if (missedOffers >= maxMissed) {
            close(WaitlistStatus.EXPIRED, now);
        } else {
            requeue();
            this.priorityAt = now;
        }
    }

    /** FULFILLED keeps the seat for the statistics; every other end clears it. */
    public void close(WaitlistStatus end, Instant now) {
        this.status = end;
        this.closedAt = now;
        this.offerExpiresAt = null;
        if (end != WaitlistStatus.FULFILLED) {
            this.offeredSeatId = null;
        }
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getZoneCode() {
        return zoneCode;
    }

    public Boolean getQuietZone() {
        return quietZone;
    }

    public Boolean getPowerOutlet() {
        return powerOutlet;
    }

    public SeatType getSeatType() {
        return seatType;
    }

    public WaitlistStatus getStatus() {
        return status;
    }

    public Instant getJoinedAt() {
        return joinedAt;
    }

    public Instant getPriorityAt() {
        return priorityAt;
    }

    public UUID getOfferedSeatId() {
        return offeredSeatId;
    }

    public UUID getLastOfferedSeatId() {
        return lastOfferedSeatId;
    }

    public Instant getOfferExpiresAt() {
        return offerExpiresAt;
    }

    public int getMissedOffers() {
        return missedOffers;
    }
}
