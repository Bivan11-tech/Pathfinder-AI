import types
from sqlalchemy import create_engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from pgvector.sqlalchemy import Vector

from app.core.database import Base
from app.models.db_models import (
    Course,
    CourseSkillMap,
    LearningResource,
    Skill,
)
from app.services.rag_engine import RAGEngine


@compiles(Vector, "sqlite")
def _compile_vector_sqlite(type_, compiler, **kw):
    return "TEXT"


def _make_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()

    db.add_all(
        [
            Skill(skill_id="dsa", name="Data Structures & Algorithms", category="Programming"),
            Skill(skill_id="databases", name="Database Systems", category="Systems"),
            Skill(skill_id="ml_basics", name="Machine Learning", category="AI/ML"),
        ]
    )
    db.flush()

    db.add_all(
        [
            Course(
                course_code="CS201",
                title="Data Structures and Algorithms",
                department="CSE",
                credits=4,
                semester_offered="Both",
                course_type="Minor",
                mode="Offline",
                syllabus_text="Trees, graphs, dynamic programming, algorithms.",
            ),
            Course(
                course_code="CS301",
                title="Database Systems",
                department="CSE",
                credits=3,
                semester_offered="Even",
                course_type="Minor",
                mode="Offline",
                syllabus_text="SQL, relational algebra, indexing, transactions.",
            ),
            Course(
                course_code="CS401",
                title="Foundations of Machine Learning",
                department="CSE",
                credits=3,
                semester_offered="Even",
                course_type="Open Elective",
                mode="Offline",
                syllabus_text="Supervised learning, regression, neural networks.",
            ),
        ]
    )
    db.flush()

    db.add_all(
        [
            CourseSkillMap(course_code="CS201", skill_id="dsa", coverage_level="advanced"),
            CourseSkillMap(course_code="CS301", skill_id="databases", coverage_level="advanced"),
            CourseSkillMap(course_code="CS401", skill_id="ml_basics", coverage_level="intermediate"),
            LearningResource(
                resource_id="RES_DSA",
                skill_id="dsa",
                title="DSA Practice Problems",
                source_type="Practice_Set",
                url="https://example.com/dsa",
                estimated_hours=10.0,
                difficulty="intermediate",
            ),
            LearningResource(
                resource_id="RES_DB",
                skill_id="databases",
                title="SQL & Indexing Lecture Notes",
                source_type="Lecture_Notes",
                url="https://example.com/db",
                estimated_hours=6.0,
                difficulty="beginner",
            ),
        ]
    )
    db.commit()
    return db


def test_retrieve_courses_fallback_and_allowed_codes():
    db = _make_session()
    rag = RAGEngine(db)

    results = rag.retrieve_courses(
        query="algorithms graphs dynamic programming",
        top_k=5,
        allowed_course_codes={"CS201", "CS301"},
    )
    assert len(results) <= 2
    codes = [r["course_code"] for r in results]
    assert "CS401" not in codes
    assert codes[0] == "CS201"
    assert results[0]["similarity"] is None

    assert rag.retrieve_courses(query="anything", allowed_course_codes=set()) == []


def test_retrieve_resources_and_skill_coverage():
    db = _make_session()
    rag = RAGEngine(db)

    if hasattr(rag, "retrieve_resources"):
        resources = rag.retrieve_resources(query="practice algorithms", skill_ids=["dsa"], top_k=5)
        assert any(r["resource_id"] == "RES_DSA" for r in resources)

    if hasattr(rag, "get_skill_coverage_for_courses"):
        coverage = rag.get_skill_coverage_for_courses(["CS201", "CS301"])
        assert any(m["skill_id"] == "dsa" for m in coverage["CS201"])
        assert any(m["skill_id"] == "databases" for m in coverage["CS301"])


def test_embed_texts_empty_and_mocked_provider(monkeypatch):
    import app.services.rag_engine as rag_module

    db = _make_session()
    rag = RAGEngine(db)

    fake_resp = types.SimpleNamespace(
        data=[
            {"embedding": [0.1, 0.2, 0.3]},
            {"embedding": [0.4, 0.5, 0.6]},
        ]
    )

    def fake_embedding(**kwargs):
        assert "input" in kwargs
        return fake_resp

    monkeypatch.setattr(rag_module, "embedding", fake_embedding)

    assert rag.embed_texts([]) == []
    assert rag.embed_query("") == []

    vecs = rag.embed_texts(["first", "second"])
    assert vecs == [[0.1, 0.2, 0.3], [0.4, 0.5, 0.6]]
    assert rag.embed_query("first") == [0.1, 0.2, 0.3]