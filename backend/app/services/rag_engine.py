from typing import Any, Optional
from litellm import embedding
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.db_models import Course, CourseSkillMap, LearningResource


class RAGEngine:
    def __init__(self, db: Session):
        self.db = db
        self.embedding_model = settings.EMBEDDING_MODEL
        self.api_key = settings.LLM_API_KEY or None
        self.api_base = settings.LLM_API_BASE or None

    def _is_postgres(self) -> bool:
        bind = self.db.get_bind()
        return bool(bind and bind.dialect.name == "postgresql")

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        kwargs: dict[str, Any] = {
            "model": self.embedding_model,
            "input": texts,
        }
        if self.api_key:
            kwargs["api_key"] = self.api_key
        if self.api_base:
            kwargs["api_base"] = self.api_base

        resp = embedding(**kwargs)
        return [item["embedding"] for item in resp.data]

    def embed_query(self, query: str) -> list[float]:
        if not query or not query.strip():
            return []
        vectors = self.embed_texts([query])
        return vectors[0] if vectors else []

    def index_knowledge_base(self, force_reembed: bool = False) -> dict[str, int]:
        courses_query = self.db.query(Course)
        if not force_reembed:
            courses_query = courses_query.filter(Course.embedding.is_(None))
        courses = courses_query.all()

        resources_query = self.db.query(LearningResource)
        if not force_reembed:
            resources_query = resources_query.filter(LearningResource.embedding.is_(None))
        resources = resources_query.all()

        embedded_courses = 0
        if courses:
            course_docs = [
                f"{c.course_code}: {c.title} ({c.course_type}, {c.department}). {c.syllabus_text or ''}"
                for c in courses
            ]
            course_vecs = self.embed_texts(course_docs)
            for course, vec in zip(courses, course_vecs):
                course.embedding = vec
                embedded_courses += 1

        embedded_resources = 0
        if resources:
            res_docs = [
                f"{r.title} [{r.source_type}, {r.difficulty}, skill={r.skill_id}]"
                for r in resources
            ]
            res_vecs = self.embed_texts(res_docs)
            for res, vec in zip(resources, res_vecs):
                res.embedding = vec
                embedded_resources += 1

        if embedded_courses or embedded_resources:
            self.db.commit()

        return {
            "courses_embedded": embedded_courses,
            "resources_embedded": embedded_resources,
        }

    def retrieve_courses(
        self,
        query: str,
        top_k: int = 8,
        allowed_course_codes: Optional[set[str]] = None,
    ) -> list[dict[str, Any]]:
        if allowed_course_codes is not None and len(allowed_course_codes) == 0:
            return []

        if self._is_postgres():
            has_embeddings = (
                self.db.query(Course.course_code).filter(Course.embedding.is_not(None)).first() is not None
            )
            if has_embeddings:
                q_vec = self.embed_query(query)
                vec_literal = "[" + ",".join(f"{x:.8f}" for x in q_vec) + "]"

                if allowed_course_codes:
                    sql = text(
                        """
                        SELECT course_code, title, department, credits, semester_offered,
                               course_type, mode, syllabus_text,
                               1 - (embedding <=> CAST(:qvec AS vector)) AS similarity
                        FROM courses
                        WHERE embedding IS NOT NULL
                          AND course_code = ANY(:codes)
                        ORDER BY embedding <=> CAST(:qvec AS vector)
                        LIMIT :k
                        """
                    )
                    rows = self.db.execute(
                        sql, {"qvec": vec_literal, "codes": list(allowed_course_codes), "k": top_k}
                    ).mappings().all()
                else:
                    sql = text(
                        """
                        SELECT course_code, title, department, credits, semester_offered,
                               course_type, mode, syllabus_text,
                               1 - (embedding <=> CAST(:qvec AS vector)) AS similarity
                        FROM courses
                        WHERE embedding IS NOT NULL
                        ORDER BY embedding <=> CAST(:qvec AS vector)
                        LIMIT :k
                        """
                    )
                    rows = self.db.execute(sql, {"qvec": vec_literal, "k": top_k}).mappings().all()

                return [dict(r) for r in rows]

        courses = self.db.query(Course).all()
        if allowed_course_codes is not None:
            courses = [c for c in courses if c.course_code in allowed_course_codes]

        terms = {t.lower() for t in query.split() if len(t) > 2}
        scored: list[tuple[int, Course]] = []
        for c in courses:
            haystack = f"{c.course_code} {c.title} {c.course_type} {c.syllabus_text or ''}".lower()
            overlap = sum(1 for t in terms if t in haystack)
            scored.append((overlap, c))

        scored.sort(key=lambda item: item[0], reverse=True)
        return [
            {
                "course_code": c.course_code,
                "title": c.title,
                "department": c.department,
                "credits": c.credits,
                "semester_offered": c.semester_offered,
                "course_type": c.course_type,
                "mode": c.mode,
                "syllabus_text": c.syllabus_text,
                "similarity": None,
            }
            for _, c in scored[:top_k]
        ]

    def retrieve_resources(
        self,
        query: str,
        skill_ids: Optional[list[str]] = None,
        preferred_formats: Optional[list[str]] = None,
        top_k: int = 10,
    ) -> list[dict[str, Any]]:
        if self._is_postgres():
            has_embeddings = (
                self.db.query(LearningResource.resource_id)
                .filter(LearningResource.embedding.is_not(None))
                .first()
                is not None
            )
            if has_embeddings:
                q_vec = self.embed_query(query)
                vec_literal = "[" + ",".join(f"{x:.8f}" for x in q_vec) + "]"

                if skill_ids:
                    sql = text(
                        """
                        SELECT resource_id, skill_id, title, source_type, url,
                               estimated_hours, difficulty,
                               1 - (embedding <=> CAST(:qvec AS vector)) AS similarity
                        FROM learning_resources
                        WHERE embedding IS NOT NULL
                          AND skill_id = ANY(:skill_ids)
                        ORDER BY embedding <=> CAST(:qvec AS vector)
                        LIMIT :k
                        """
                    )
                    rows = self.db.execute(
                        sql, {"qvec": vec_literal, "skill_ids": skill_ids, "k": top_k}
                    ).mappings().all()
                else:
                    sql = text(
                        """
                        SELECT resource_id, skill_id, title, source_type, url,
                               estimated_hours, difficulty,
                               1 - (embedding <=> CAST(:qvec AS vector)) AS similarity
                        FROM learning_resources
                        WHERE embedding IS NOT NULL
                        ORDER BY embedding <=> CAST(:qvec AS vector)
                        LIMIT :k
                        """
                    )
                    rows = self.db.execute(sql, {"qvec": vec_literal, "k": top_k}).mappings().all()

                results = [dict(r) for r in rows]
                if preferred_formats:
                    pref_lower = {p.lower() for p in preferred_formats}
                    results.sort(
                        key=lambda r: (
                            1
                            if any(
                                p in (r.get("source_type") or "").lower()
                                or p in (r.get("title") or "").lower()
                                for p in pref_lower
                            )
                            else 0,
                            r.get("similarity") or 0.0,
                        ),
                        reverse=True,
                    )
                return results[:top_k]

        q = self.db.query(LearningResource)
        if skill_ids:
            q = q.filter(LearningResource.skill_id.in_(skill_ids))
        resources = q.all()

        terms = {t.lower() for t in query.split() if len(t) > 2}
        pref_lower = {p.lower() for p in preferred_formats} if preferred_formats else set()

        def _fallback_key(r: LearningResource) -> tuple[int, int]:
            haystack = f"{r.title} {r.source_type} {r.difficulty} {r.skill_id}".lower()
            pref_match = 1 if pref_lower and any(p in haystack for p in pref_lower) else 0
            overlap = sum(1 for t in terms if t in haystack)
            return (pref_match, overlap)

        resources.sort(key=_fallback_key, reverse=True)
        return [
            {
                "resource_id": r.resource_id,
                "skill_id": r.skill_id,
                "title": r.title,
                "source_type": r.source_type,
                "url": r.url,
                "estimated_hours": r.estimated_hours,
                "difficulty": r.difficulty,
                "similarity": None,
            }
            for r in resources[:top_k]
        ]

    def get_skill_coverage_for_courses(self, course_codes: list[str]) -> dict[str, list[dict[str, str]]]:
        if not course_codes:
            return {}
        rows = (
            self.db.query(CourseSkillMap)
            .filter(CourseSkillMap.course_code.in_(course_codes))
            .all()
        )
        grouped: dict[str, list[dict[str, str]]] = {code: [] for code in course_codes}
        for row in rows:
            grouped.setdefault(row.course_code, []).append(
                {"skill_id": row.skill_id, "coverage_level": row.coverage_level}
            )
        return grouped