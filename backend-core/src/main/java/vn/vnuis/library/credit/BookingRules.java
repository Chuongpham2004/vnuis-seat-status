package vn.vnuis.library.credit;

import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import vn.vnuis.library.config.CreditProperties;
import vn.vnuis.library.credit.CreditService.CreditChange;
import vn.vnuis.library.domain.ReservationStatus;
import vn.vnuis.library.domain.User;
import vn.vnuis.library.error.ApiException;
import vn.vnuis.library.repository.ReservationRepository;
import vn.vnuis.library.repository.UserRepository;

/** Who may take a seat in advance: the same rules for a direct booking and for joining the waitlist. */
@Component
public class BookingRules {

    /** @param probation the credit reset applied on the way, or null */
    public record Eligible(User user, CreditChange probation) {
    }

    private final CreditService credit;
    private final UserRepository users;
    private final ReservationRepository reservations;
    private final CreditProperties props;

    public BookingRules(CreditService credit, UserRepository users, ReservationRepository reservations,
                        CreditProperties props) {
        this.credit = credit;
        this.users = users;
        this.reservations = reservations;
        this.props = props;
    }

    /**
     * Holds the user's row lock until the caller's transaction ends, so booking and joining the
     * waitlist at the same moment are serialised.
     *
     * @throws ApiException 403 USER_BANNED | INSUFFICIENT_CREDIT, 409 USER_HAS_ACTIVE_RESERVATION
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Eligible requireCanBook(UUID userId, Instant now) {
        // An expired ban below 60 is reset to 60 first, so the student can book again.
        CreditChange probation = credit.resetProbationIfDue(userId).orElse(null);
        User user = users.findById(userId)
                .orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "User not found"));
        if (user.isBannedAt(now)) {
            throw ApiException.forbidden("USER_BANNED", "Advance booking is suspended until " + user.getBannedUntil());
        }
        if (user.getCreditScore() < props.minToBook()) {
            throw ApiException.forbidden("INSUFFICIENT_CREDIT", "Credit score " + user.getCreditScore()
                    + " is below the minimum of " + props.minToBook());
        }
        if (reservations.existsByUserIdAndStatusIn(userId, ReservationStatus.OPEN)) {
            throw ApiException.conflict("USER_HAS_ACTIVE_RESERVATION", "You already have an open reservation");
        }
        return new Eligible(user, probation);
    }
}
