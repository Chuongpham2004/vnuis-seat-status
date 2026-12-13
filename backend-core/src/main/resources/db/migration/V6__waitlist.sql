-- =====================================================================
-- V6: Smart waitlist. When no suitable seat is free a student queues with
-- their criteria; a released seat is held for the best match for a short
-- offer window before anyone else can book it.
-- =====================================================================
CREATE TABLE waitlist_entries (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID        NOT NULL REFERENCES users (id),
    -- criteria, NULL = any
    zone_code         VARCHAR(16) REFERENCES zones (code),
    quiet_zone        BOOLEAN,
    power_outlet      BOOLEAN,
    seat_type         VARCHAR(16) CHECK (seat_type IN ('SINGLE', 'GROUP_TABLE')),
    status            VARCHAR(16) NOT NULL DEFAULT 'WAITING'
                      CHECK (status IN ('WAITING', 'OFFERED', 'FULFILLED', 'EXPIRED', 'CANCELLED')),
    joined_at         TIMESTAMPTZ NOT NULL,
    -- Queue order: join time minus a small head start for a good credit score.
    priority_at       TIMESTAMPTZ NOT NULL,
    offered_seat_id   UUID        REFERENCES seats (id),
    offer_expires_at  TIMESTAMPTZ,
    missed_offers     INT         NOT NULL DEFAULT 0,
    closed_at         TIMESTAMPTZ,
    CHECK ((status = 'OFFERED') = (offer_expires_at IS NOT NULL)),
    CHECK (status <> 'OFFERED' OR offered_seat_id IS NOT NULL)
);

-- One open entry per student, one open offer per seat (same idea as ux_reservations_*_open).
CREATE UNIQUE INDEX ux_waitlist_user_open
    ON waitlist_entries (user_id) WHERE status IN ('WAITING', 'OFFERED');
CREATE UNIQUE INDEX ux_waitlist_seat_offer
    ON waitlist_entries (offered_seat_id) WHERE status = 'OFFERED';
CREATE INDEX idx_waitlist_queue
    ON waitlist_entries (priority_at) WHERE status = 'WAITING';

-- Bookings that came from a waitlist offer.
ALTER TABLE reservations DROP CONSTRAINT reservations_booking_source_check;
ALTER TABLE reservations ADD CONSTRAINT reservations_booking_source_check
    CHECK (booking_source IN ('APP_MAP', 'AI_CHATBOT', 'WALK_IN', 'WAITLIST'));
