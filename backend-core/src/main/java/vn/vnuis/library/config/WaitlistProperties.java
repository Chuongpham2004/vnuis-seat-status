package vn.vnuis.library.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/** Waitlist rules ({@code app.waitlist.*}). */
@ConfigurationProperties("app.waitlist")
public record WaitlistProperties(
        /** How long a released seat is held for the invited student (face check included). */
        @DefaultValue("120") long offerTtlSeconds,
        /** Unanswered offers before the entry is closed. */
        @DefaultValue("2") int maxMissedOffers,
        /** Queue head start of a student with a full credit score; 0 at the booking minimum. */
        @DefaultValue("300") long creditBonusSeconds,
        /** Entries older than this are closed. */
        @DefaultValue("14400") long maxWaitSeconds) {

    public Duration offerTtl() {
        return Duration.ofSeconds(offerTtlSeconds);
    }

    public Duration maxWait() {
        return Duration.ofSeconds(maxWaitSeconds);
    }
}
