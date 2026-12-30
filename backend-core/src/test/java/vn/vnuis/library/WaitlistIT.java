package vn.vnuis.library;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import vn.vnuis.library.domain.Enums.Role;
import vn.vnuis.library.domain.SeatStatus;
import vn.vnuis.library.domain.User;
import vn.vnuis.library.seat.SeatCatalog;
import vn.vnuis.library.seat.SeatInfo;
import vn.vnuis.library.seat.SeatState;
import vn.vnuis.library.seat.SeatStateBootstrapper;
import vn.vnuis.library.seat.SeatStateMachine;
import vn.vnuis.library.seat.SeatStateStore;

/**
 * Waitlist offers (3 s window). Every sensor starts OFFLINE, which makes the library "full": only the
 * seats a test brings online can ever be offered.
 */
@TestPropertySource(properties = {
        "app.seat.reservation-ttl-seconds=60",
        "app.seat.reconcile-interval-ms=600000", // the tests prove the event path, not the safety net
})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class WaitlistIT extends AbstractIntegrationTest {

    private static final Duration TIMEOUT = Duration.ofSeconds(20);
    private static final AtomicInteger SEQ = new AtomicInteger();
    private static final Map<String, Object> ZONE_A = Map.of("zoneCode", "A");

    @Autowired
    SeatCatalog catalog;
    @Autowired
    SeatStateStore store;
    @Autowired
    SeatStateMachine machine;
    @Autowired
    SeatStateBootstrapper bootstrapper;
    @Autowired
    JdbcTemplate jdbc;

    @BeforeEach
    @AfterEach
    void cleanLibrary() {
        jdbc.update("UPDATE waitlist_entries SET status = 'CANCELLED', offer_expires_at = NULL WHERE status IN ('WAITING','OFFERED')");
        for (SeatInfo s : catalog.all()) {
            store.updatePhysical(s.seatCode(), false, null);
            store.updateDeviceOnline(s.seatCode(), false);
            SeatState state = store.require(s.seatCode());
            if (state.status() != SeatStatus.AVAILABLE || state.offeredUntil() != null) {
                machine.forceRelease(s.seatCode());
            }
        }
    }

    private String student(int credit) {
        String code = "WL%03d".formatted(SEQ.incrementAndGet());
        return jwt.issue(users.saveAndFlush(
                new User(code, code.toLowerCase() + "@test.local", "x", "Waiting " + code, Role.STUDENT, credit)));
    }

    /** Online and booked by someone, i.e. the next release can be offered. */
    private UUID taken(String seatCode, String token) {
        store.updateDeviceOnline(seatCode, true);
        ResponseEntity<String> booked = book(token, seatCode);
        assertThat(booked.getStatusCode().value()).as(booked.getBody()).isEqualTo(201);
        return idOf(booked);
    }

    private ResponseEntity<String> join(String token, Map<String, Object> criteria) {
        return call(HttpMethod.POST, "/waitlist/me", token, criteria);
    }

    private void joined(String token, Map<String, Object> criteria) {
        ResponseEntity<String> r = join(token, criteria);
        assertThat(r.getStatusCode().value()).as(r.getBody()).isEqualTo(201);
    }

    private void cancel(String token, UUID reservation) {
        assertThat(call(HttpMethod.POST, "/reservations/" + reservation + "/cancel", token, null)
                .getStatusCode().value()).isEqualTo(200);
    }

    private JsonNode entry(String token) {
        ResponseEntity<String> r = call(HttpMethod.GET, "/waitlist/me", token, null);
        return r.getStatusCode().value() == 204 ? null : json(r);
    }

    private String offeredSeat(String token) {
        JsonNode e = entry(token);
        return e == null || !e.hasNonNull("offeredSeatCode") ? null : e.get("offeredSeatCode").asText();
    }

    private static String code(JsonNode body) {
        return body.get("code").asText();
    }

    @Test
    void releasedSeatIsHeldForTheFirstStudent_whoAcceptsItByBooking() {
        String holder = student(100);
        String first = student(100);
        String second = student(100);
        String outsider = student(100);
        UUID reservation = taken("A-02", holder);
        joined(first, ZONE_A);
        joined(second, ZONE_A);
        assertThat(entry(second).get("position").asInt()).isEqualTo(2);

        cancel(holder, reservation);

        assertThat(offeredSeat(first)).isEqualTo("A-02");
        assertThat(offeredSeat(second)).isNull();
        assertThat(store.require("A-02").offeredUntil()).isNotNull();

        ResponseEntity<String> stolen = book(outsider, "A-02");
        assertThat(stolen.getStatusCode().value()).isEqualTo(409);
        assertThat(code(json(stolen))).isEqualTo("SEAT_OFFERED");

        ResponseEntity<String> accepted = book(first, "A-02");
        assertThat(accepted.getStatusCode().value()).as(accepted.getBody()).isEqualTo(201);
        assertThat(json(accepted).get("bookingSource").asText()).isEqualTo("WAITLIST");
        assertThat(entry(first)).isNull();
        assertThat(store.require("A-02").offeredUntil()).isNull();
    }

    @Test
    void unansweredOfferGoesToTheNextStudent_andTwoMissesCloseTheEntry() {
        String holder = student(100);
        String absent = student(100);
        String next = student(100);
        UUID reservation = taken("A-03", holder);
        joined(absent, ZONE_A);
        joined(next, ZONE_A);

        cancel(holder, reservation);
        assertThat(offeredSeat(absent)).isEqualTo("A-03");

        await().atMost(TIMEOUT).until(() -> "A-03".equals(offeredSeat(next)));
        assertThat(entry(absent).get("missedOffers").asInt()).isEqualTo(1);
        // Nobody answers: back to `absent` (now behind `next`), whose second miss ends the entry.
        await().atMost(TIMEOUT).until(() -> entry(absent) == null);
    }

    @Test
    void onlySeatsMeetingTheCriteriaAreOffered() {
        String holder = student(100);
        String picky = student(100);
        String easy = student(100);
        UUID reservation = taken("A-02", holder); // zone A, no power outlet
        assertThat(catalog.require("A-02").hasPowerOutlet()).isFalse();
        joined(picky, Map.of("powerOutlet", true));
        joined(easy, Map.of("quietZone", true));

        cancel(holder, reservation);

        assertThat(offeredSeat(picky)).isNull();
        assertThat(offeredSeat(easy)).isEqualTo("A-02");
    }

    @Test
    void creditGivesAHeadStart_butOnlyASmallOne() {
        String holder = student(100);
        String lowCredit = student(60);
        String fullCredit = student(100);
        UUID reservation = taken("A-04", holder);
        joined(lowCredit, ZONE_A); // seconds earlier, but the bonus of 100 credit is 5 minutes
        joined(fullCredit, ZONE_A);

        cancel(holder, reservation);

        assertThat(offeredSeat(fullCredit)).isEqualTo("A-04");
        assertThat(offeredSeat(lowCredit)).isNull();
    }

    @Test
    void seatsReleasedTogetherNeverInviteTheSameStudentTwice() throws Exception {
        List<String> holders = new ArrayList<>();
        List<UUID> reservations = new ArrayList<>();
        List<String> seats = List.of("A-06", "A-07", "A-08", "A-09");
        for (String seat : seats) {
            holders.add(student(100));
            reservations.add(taken(seat, holders.getLast()));
        }
        List<String> waiting = List.of(student(100), student(100), student(100));
        waiting.forEach(t -> joined(t, ZONE_A));

        List<Thread> threads = new ArrayList<>();
        for (int i = 0; i < seats.size(); i++) {
            int n = i;
            threads.add(Thread.ofVirtual().start(() -> cancel(holders.get(n), reservations.get(n))));
        }
        for (Thread t : threads) {
            t.join();
        }

        assertThat(waiting.stream().map(this::offeredSeat).toList()).doesNotContainNull().doesNotHaveDuplicates();
        assertThat(seats.stream().filter(s -> store.require(s).offeredUntil() != null)).hasSize(3);
    }

    @Test
    void walkInWins_andTheInvitedStudentKeepsTheirPlace() {
        String holder = student(100);
        String invited = student(100);
        UUID reservation = taken("A-11", holder);
        joined(invited, ZONE_A);
        cancel(holder, reservation);
        assertThat(offeredSeat(invited)).isEqualTo("A-11");

        sensor("A-11", true); // walk-in grace 2 s < offer 3 s

        await().atMost(TIMEOUT).until(() -> store.require("A-11").status() == SeatStatus.OCCUPIED);
        JsonNode e = entry(invited);
        assertThat(e.get("status").asText()).isEqualTo("WAITING");
        assertThat(e.get("missedOffers").asInt()).isZero();
    }

    @Test
    void checkOutWhileStillSeated_offersTheSeatOnceTheStudentLeaves() {
        String holder = student(100);
        String waiting = student(100);
        UUID reservation = taken("A-12", holder);
        sensor("A-12", true);
        await().atMost(TIMEOUT).until(() -> store.require("A-12").physicalOccupied());
        assertThat(checkIn(holder, reservation, catalog.require("A-12").qrCodeToken()).getStatusCode().value())
                .isEqualTo(200);
        joined(waiting, ZONE_A);

        call(HttpMethod.POST, "/reservations/" + reservation + "/check-out", holder, null);
        assertThat(offeredSeat(waiting)).isNull();
        sensor("A-12", false);

        await().atMost(TIMEOUT).until(() -> "A-12".equals(offeredSeat(waiting)));
    }

    @Test
    void leavingPassesTheOfferOn() {
        String holder = student(100);
        String first = student(100);
        String second = student(100);
        UUID reservation = taken("A-13", holder);
        joined(first, ZONE_A);
        joined(second, ZONE_A);
        cancel(holder, reservation);

        assertThat(call(HttpMethod.DELETE, "/waitlist/me", first, null).getStatusCode().value()).isEqualTo(204);

        assertThat(entry(first)).isNull();
        assertThat(offeredSeat(second)).isEqualTo("A-13");
    }

    @Test
    void bookingAnotherSeatPassesTheOfferOn() {
        String holder = student(100);
        String first = student(100);
        String second = student(100);
        UUID reservation = taken("A-14", holder);
        joined(first, ZONE_A);
        joined(second, ZONE_A);
        cancel(holder, reservation);
        assertThat(offeredSeat(first)).isEqualTo("A-14");

        ResponseEntity<String> other = book(first, "B-11");

        assertThat(json(other).get("bookingSource").asText()).isEqualTo("APP_MAP");
        assertThat(entry(first)).isNull();
        assertThat(offeredSeat(second)).isEqualTo("A-14");
    }

    @Test
    void deadSensorWithdrawsTheOffer() {
        String holder = student(100);
        String invited = student(100);
        UUID reservation = taken("A-16", holder);
        joined(invited, ZONE_A);
        cancel(holder, reservation);
        assertThat(offeredSeat(invited)).isEqualTo("A-16");

        publish("library/zone/A/seat/A-16/status", "{\"deviceId\":\"SIM-A16\",\"status\":\"OFFLINE\"}");

        await().atMost(Duration.ofSeconds(2)).until(() -> store.require("A-16").offeredUntil() == null);
        assertThat(entry(invited).get("status").asText()).isEqualTo("WAITING");
        assertThat(entry(invited).get("missedOffers").asInt()).isZero();
    }

    @Test
    void offerSurvivesARestart() {
        String holder = student(100);
        String invited = student(100);
        UUID reservation = taken("A-17", holder);
        joined(invited, ZONE_A);
        cancel(holder, reservation);

        bootstrapper.syncAll();

        assertThat(store.require("A-17").offeredUntil()).isNotNull();
        assertThat(book(invited, "A-17").getStatusCode().value()).isEqualTo(201);
    }

    @Test
    void joinIsRefusedWhenItMakesNoSense() {
        String token = student(100);
        store.updateDeviceOnline("A-18", true);
        assertThat(code(json(join(token, ZONE_A)))).isEqualTo("MATCHING_SEAT_AVAILABLE");
        store.updateDeviceOnline("A-18", false);

        ResponseEntity<String> impossible = join(token, Map.of("zoneCode", "A", "seatType", "GROUP_TABLE"));
        assertThat(impossible.getStatusCode().value()).isEqualTo(400);
        assertThat(code(json(impossible))).isEqualTo("NO_SUCH_SEAT");

        joined(token, ZONE_A);
        assertThat(code(json(join(token, ZONE_A)))).isEqualTo("ALREADY_WAITING");

        assertThat(code(json(join(student(59), ZONE_A)))).isEqualTo("INSUFFICIENT_CREDIT");

        String booked = student(100);
        taken("A-19", booked);
        assertThat(code(json(join(booked, ZONE_A)))).isEqualTo("USER_HAS_ACTIVE_RESERVATION");

        ResponseEntity<String> forged = call(HttpMethod.POST, "/reservations", student(100),
                Map.of("seatCode", "B-12", "source", "WAITLIST"));
        assertThat(code(json(forged))).isEqualTo("INVALID_SOURCE");
    }
}
