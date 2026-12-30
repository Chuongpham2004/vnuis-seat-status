package vn.vnuis.library.repository;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import vn.vnuis.library.domain.Enums.WaitlistStatus;
import vn.vnuis.library.domain.WaitlistEntry;

public interface WaitlistRepository extends JpaRepository<WaitlistEntry, UUID> {

    Optional<WaitlistEntry> findFirstByUserIdAndStatusIn(UUID userId, Collection<WaitlistStatus> statuses);

    List<WaitlistEntry> findByStatus(WaitlistStatus status);

    List<WaitlistEntry> findByStatusAndOfferExpiresAtBefore(WaitlistStatus status, Instant cutoff);

    long countByStatus(WaitlistStatus status);

    long countByStatusAndPriorityAtBefore(WaitlistStatus status, Instant priorityAt);

    /**
     * Locks the first waiting student this seat suits and who may book right now. SKIP LOCKED: two seats
     * released at the same moment pick two different students instead of blocking on (or both inviting) one.
     */
    @Query(value = """
            SELECT w.* FROM waitlist_entries w JOIN users u ON u.id = w.user_id
             WHERE w.status = 'WAITING'
               AND (w.zone_code IS NULL OR w.zone_code = :zone)
               AND (w.quiet_zone IS NOT TRUE OR :quiet)
               AND (w.power_outlet IS NOT TRUE OR :power)
               AND (w.seat_type IS NULL OR w.seat_type = :type)
               AND w.user_id <> :skipUser
               AND u.credit_score >= :minCredit
               AND (u.banned_until IS NULL OR u.banned_until <= :now)
               AND NOT EXISTS (SELECT 1 FROM reservations r
                                WHERE r.user_id = w.user_id AND r.status IN ('PENDING', 'ACTIVE'))
             ORDER BY w.priority_at, w.joined_at
             LIMIT 1
             FOR UPDATE OF w SKIP LOCKED
            """, nativeQuery = true)
    Optional<WaitlistEntry> lockNextFor(@Param("zone") String zone, @Param("quiet") boolean quiet,
                                        @Param("power") boolean power, @Param("type") String type,
                                        @Param("minCredit") int minCredit, @Param("now") Instant now,
                                        @Param("skipUser") UUID skipUser);

    // Row locks. Hibernate does not refresh an entity that is already loaded in the session, so callers
    // must lock first and never read the entry beforehand in the same transaction.

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WaitlistEntry w where w.id = :id and w.status = :status")
    Optional<WaitlistEntry> lockByIdAndStatus(@Param("id") UUID id, @Param("status") WaitlistStatus status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WaitlistEntry w where w.offeredSeatId = :seatId and w.status = :status")
    Optional<WaitlistEntry> lockBySeatAndStatus(@Param("seatId") UUID seatId, @Param("status") WaitlistStatus status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WaitlistEntry w where w.userId = :userId and w.status in :statuses")
    Optional<WaitlistEntry> lockByUserAndStatusIn(@Param("userId") UUID userId,
                                                  @Param("statuses") Collection<WaitlistStatus> statuses);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WaitlistEntry w where w.status = :status and w.joinedAt < :cutoff")
    List<WaitlistEntry> lockByStatusAndJoinedBefore(@Param("status") WaitlistStatus status,
                                                    @Param("cutoff") Instant cutoff);

    /** Who a seat is on offer to; a scalar, so it does not load the entry. */
    @Query("select w.userId from WaitlistEntry w where w.offeredSeatId = :seatId and w.status = :status")
    Optional<UUID> findUserBySeatAndStatus(@Param("seatId") UUID seatId, @Param("status") WaitlistStatus status);
}
