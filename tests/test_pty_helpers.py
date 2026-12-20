"""Unit checks for strict terminal target parsing without opening devices/network."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
from pty_bridge import _parse_ssh_target


def test_ssh_host_and_port():
    assert _parse_ssh_target("operator@router.example:2222") == ("operator", "router.example", 2222)
    assert _parse_ssh_target("router.example") == ("root", "router.example", 22)
    assert _parse_ssh_target("admin@[2001:db8::1]:2200") == ("admin", "2001:db8::1", 2200)


def test_ssh_port_validation():
    for target in ("host:0", "host:65536", "host:notaport", "admin@[]:22"):
        try:
            _parse_ssh_target(target)
        except ValueError:
            continue
        raise AssertionError(f"target unexpectedly accepted: {target}")
