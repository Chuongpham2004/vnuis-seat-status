package vn.vnuis.library.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import vn.vnuis.library.seat.SeatStateMachine;
import vn.vnuis.library.security.AuthUser;
import vn.vnuis.library.waitlist.WaitlistService;
import vn.vnuis.library.web.dto.Dtos.JoinWaitlistRequest;
import vn.vnuis.library.web.dto.Dtos.WaitlistView;

/** The signed-in student's place in the queue. An offer is accepted with a normal POST /reservations. */
@RestController
@RequestMapping("/api/v1/waitlist/me")
public class WaitlistController {

    private final WaitlistService waitlist;
    private final SeatStateMachine stateMachine;

    public WaitlistController(WaitlistService waitlist, SeatStateMachine stateMachine) {
        this.waitlist = waitlist;
        this.stateMachine = stateMachine;
    }

    /**
     * 201 / 400 NO_SUCH_SEAT / 403 USER_BANNED|INSUFFICIENT_CREDIT
     * / 409 MATCHING_SEAT_AVAILABLE|ALREADY_WAITING|USER_HAS_ACTIVE_RESERVATION|FACE_NOT_ENROLLED
     */
    @PostMapping
    public ResponseEntity<WaitlistView> join(@AuthenticationPrincipal AuthUser auth,
                                             @RequestBody JoinWaitlistRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(waitlist.join(auth.id(), request));
    }

    /** 200 with the open entry, or 204 when not waiting. */
    @GetMapping
    public ResponseEntity<WaitlistView> current(@AuthenticationPrincipal AuthUser auth) {
        return waitlist.current(auth.id()).map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** Leaves the queue; a seat on offer goes to the next student at once. */
    @DeleteMapping
    public ResponseEntity<Void> leave(@AuthenticationPrincipal AuthUser auth) {
        stateMachine.leaveWaitlist(auth.id());
        return ResponseEntity.noContent().build();
    }
}
