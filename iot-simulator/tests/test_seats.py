from simulator.config import Settings
from simulator.seats import load_seats


def test_simulates_every_seat():
    seats = {s.seat_code: s for s in load_seats(Settings(backend_url=None))}
    assert len(seats) == 60
    assert seats["A-01"].device_id == "SIM-A01"


def test_sim_seats_limits_the_number_of_seats():
    assert len(load_seats(Settings(backend_url=None, sim_seats=5))) == 5
