package vn.vnuis.library.seat;

import java.time.Instant;
import java.util.UUID;
import vn.vnuis.library.domain.SeatStatus;

/** Live seat state, mirrored in the Redis hash {@code seat:state:{seat_code}}. */
public record SeatState(
        String seatId,
        String seatCode,
        String zoneCode,
        SeatStatus status,
        boolean physicalOccupied,
        Double lastDistanceCm,
        String currentUserId,
        String currentReservationId,
        boolean deviceOnline,
        Instant stateUpdatedAt,
        /** While AVAILABLE: the seat is held for a waitlisted student until then. Null = nobody. */
        Instant offeredUntil) {

    /** New status with a new owner (null user/reservation clears them). */
    public SeatState withStatus(SeatStatus next, UUID userId, UUID reservationId) {
        return new SeatState(seatId, seatCode, zoneCode, next, physicalOccupied, lastDistanceCm,
                userId == null ? null : userId.toString(),
                reservationId == null ? null : reservationId.toString(),
                deviceOnline, Instant.now(), null);
    }

    /** New status, same owner. */
    public SeatState withStatus(SeatStatus next) {
        return new SeatState(seatId, seatCode, zoneCode, next, physicalOccupied, lastDistanceCm,
                currentUserId, currentReservationId, deviceOnline, Instant.now(), null);
    }

    public SeatState withPhysical(boolean present, Double distanceCm) {
        return new SeatState(seatId, seatCode, zoneCode, status, present, distanceCm,
                currentUserId, currentReservationId, deviceOnline, stateUpdatedAt, offeredUntil);
    }

    public SeatState withDeviceOnline(boolean online) {
        return new SeatState(seatId, seatCode, zoneCode, status, physicalOccupied, lastDistanceCm,
                currentUserId, currentReservationId, online, stateUpdatedAt, offeredUntil);
    }

    /** Starts (or, with null, ends) a waitlist offer on an AVAILABLE seat. */
    public SeatState withOffer(Instant until) {
        return new SeatState(seatId, seatCode, zoneCode, status, physicalOccupied, lastDistanceCm,
                currentUserId, currentReservationId, deviceOnline, Instant.now(), until);
    }

    /** Free for anyone to book right now: nobody on it, not offered, and its sensor can confirm a check-in. */
    public boolean isFree() {
        return status == SeatStatus.AVAILABLE && offeredUntil == null && !physicalOccupied && deviceOnline;
    }

    public UUID currentUserUuid() {
        return currentUserId == null ? null : UUID.fromString(currentUserId);
    }
}
