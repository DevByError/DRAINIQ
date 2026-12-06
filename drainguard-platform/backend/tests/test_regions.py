from app import regions


def test_state_matching():
    assert regions.state_of("Petaling Jaya, Selangor") == "SGR"
    assert regions.state_of("Cheras, Kuala Lumpur, Selangor border") == "KUL"
    assert regions.state_of("George Town, Penang") == "PNG"
    assert regions.state_of("Somewhere") is None


def test_summary_has_every_state_and_zeros_without_sensors():
    from app.db import Base, SessionLocal, engine
    from app.models import Site
    from app import config
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if not db.query(Site).first():
            db.add(Site(**config.DEFAULT_SITE)); db.commit()
        out = regions.summary(db)
    assert len(out["states"]) == 16
    others = [s for s in out["states"] if s["sites"] == 0]
    assert others and all(s["risk"] == 0 and s["flow_lps"] == 0 and not s["has_data"] for s in others)
