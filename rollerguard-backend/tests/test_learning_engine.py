"""Rekursiver Lernmechanismus: Gewichts-Adaption, Persistenz, Reset."""
from __future__ import annotations

from services.learning_engine import RecursiveLearner


def test_defaultgewicht_ist_neutral() -> None:
    learner = RecursiveLearner()
    assert learner.weight_for("unbekannte-quelle") == 1.0


def test_erfolge_erhoehen_gewicht_bis_maximum(tmp_path) -> None:
    learner = RecursiveLearner(path=str(tmp_path / "l.json"))
    stats = None
    for _ in range(10):
        stats = learner.record("wigle", success=True)
    assert stats is not None
    assert stats["attempts"] == 10
    assert stats["successes"] == 10
    # Erfolgsquote 1.0 → Gewicht = 0.5 + 1.5 · 1.0 = 2.0 (Maximum)
    assert stats["weight"] == 2.0
    assert learner.weight_for("wigle") == 2.0


def test_misserfolge_senken_gewicht_bis_minimum(tmp_path) -> None:
    learner = RecursiveLearner(path=str(tmp_path / "l.json"))
    for _ in range(10):
        stats = learner.record("findmy-apple", success=False)
    # Erfolgsquote 0.0 → Gewicht = 0.5 (Minimum)
    assert stats["weight"] == 0.5


def test_gewicht_bleibt_in_grenzen_0_5_bis_2_0(tmp_path) -> None:
    learner = RecursiveLearner(path=str(tmp_path / "l.json"))
    for success in [True, False, False, True, False, True, True, False]:
        stats = learner.record("aprs", success=success)
    assert 0.5 <= stats["weight"] <= 2.0


def test_gemischte_bilanz_liegt_nahe_1(tmp_path) -> None:
    learner = RecursiveLearner(path=str(tmp_path / "l.json"))
    learner.record("oepnv", success=True)
    stats = learner.record("oepnv", success=False)
    # Erfolgsquote 0.5 → Gewicht = 0.5 + 1.5 · 0.5 = 1.25
    assert stats["attempts"] == 2
    assert stats["weight"] == 1.25


def test_persistenz_und_neuladen(tmp_path) -> None:
    path = str(tmp_path / "l.json")
    first = RecursiveLearner(path=path)
    first.record("wigle", success=True)
    first.record("wigle", success=True)

    reloaded = RecursiveLearner(path=path)
    assert reloaded.summary() == first.summary()
    assert reloaded.weight_for("wigle") == first.weight_for("wigle")


def test_reset_leert_die_tabelle(tmp_path) -> None:
    learner = RecursiveLearner(path=str(tmp_path / "l.json"))
    learner.record("wigle", success=True)
    learner.reset()
    assert learner.summary() == {}
    assert learner.weight_for("wigle") == 1.0


def test_quellen_unabhaengig_voneinander(tmp_path) -> None:
    learner = RecursiveLearner(path=str(tmp_path / "l.json"))
    for _ in range(5):
        learner.record("wigle", success=True)
    learner.record("helium", success=False)
    assert learner.weight_for("wigle") == 2.0
    assert learner.weight_for("helium") == 0.5
    assert learner.weight_for("oepnv") == 1.0
