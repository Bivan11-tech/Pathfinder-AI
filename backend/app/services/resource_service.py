from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import Session

from app.models.db_models import LearningResource, Skill, Student
from app.services.deterministic_engine import DeterministicEngine
from app.services.rag_engine import RAGEngine

_SKILL_ALIASES = {
    "dbms": "databases",
    "linear_algebra": "linear_alg",
}


class ResourceService:
    def __init__(self, db: Session):
        self.db = db
        self.engine = DeterministicEngine(db)
        self.rag = RAGEngine(db)

    def _serialize_resource(self, res: LearningResource, skill: Skill | None = None) -> dict[str, Any]:
        return {
            "resource_id": res.resource_id,
            "skill_id": res.skill_id,
            "skill_name": skill.name if skill else None,
            "title": res.title,
            "source_type": res.source_type,
            "url": res.url,
            "estimated_hours": res.estimated_hours,
            "difficulty": res.difficulty,
        }

    def list_resources(
        self,
        q: str | None = None,
        skill_id: str | None = None,
        difficulty: str | None = None,
        source_type: str | None = None,
        sort_by: str = "resource_id",
        sort_order: str = "asc",
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        query = self.db.query(LearningResource)

        if q and q.strip():
            pattern = f"%{q.strip()}%"
            query = query.filter(
                or_(
                    LearningResource.title.ilike(pattern),
                    LearningResource.resource_id.ilike(pattern),
                    LearningResource.source_type.ilike(pattern),
                )
            )
        if skill_id:
            canonical = _SKILL_ALIASES.get(skill_id.strip(), skill_id.strip())
            query = query.filter(LearningResource.skill_id == canonical)
        if difficulty:
            query = query.filter(LearningResource.difficulty.ilike(difficulty.strip()))
        if source_type:
            query = query.filter(LearningResource.source_type.ilike(source_type.strip()))

        sort_columns = {
            "resource_id": LearningResource.resource_id,
            "title": LearningResource.title,
            "estimated_hours": LearningResource.estimated_hours,
            "difficulty": LearningResource.difficulty,
        }
        col = sort_columns.get(sort_by)
        if col is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid sort_by '{sort_by}'. Allowed: {', '.join(sort_columns.keys())}",
            )
        order_fn = desc if sort_order.lower() == "desc" else asc
        query = query.order_by(order_fn(col))

        total = query.count()
        rows = query.offset(offset).limit(limit).all()
        skill_ids = {r.skill_id for r in rows}
        skills_map = (
            {s.skill_id: s for s in self.db.query(Skill).filter(Skill.skill_id.in_(skill_ids)).all()}
            if skill_ids
            else {}
        )
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [self._serialize_resource(r, skills_map.get(r.skill_id)) for r in rows],
        }

    def get_resource(self, resource_id: str) -> dict[str, Any]:
        res = (
            self.db.query(LearningResource)
            .filter(LearningResource.resource_id == resource_id)
            .first()
        )
        if not res:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Learning resource '{resource_id}' not found.",
            )
        skill = self.db.query(Skill).filter(Skill.skill_id == res.skill_id).first()
        return self._serialize_resource(res, skill)

    def recommend_for_student(
        self,
        student: Student,
        skill_id: str | None = None,
        difficulty: str | None = None,
        preferred_format: str | None = None,
        limit: int = 10,
    ) -> dict[str, Any]:
        proficiencies = self.engine.compute_skill_proficiencies(student.student_id)
        gaps = self.engine.compute_skill_gaps(student, proficiencies)
        gap_map: dict[str, dict[str, Any]] = {}
        for g in gaps:
            canonical = _SKILL_ALIASES.get(g["skill_id"], g["skill_id"])
            gap_map[canonical] = g

        if skill_id:
            target_skill_ids = [_SKILL_ALIASES.get(skill_id.strip(), skill_id.strip())]
        else:
            target_skill_ids = list(gap_map.keys()) or None

        prefs = student.preferences or {}
        pref_formats: list[str] = []
        if preferred_format:
            pref_formats.append(preferred_format.strip())
        elif prefs.get("preferred_formats"):
            pref_formats.extend(str(p) for p in prefs["preferred_formats"])
        elif prefs.get("formats"):
            pref_formats.extend(str(p) for p in prefs["formats"])
        elif prefs.get("format"):
            pref_formats.append(str(prefs["format"]))

        query_parts = [f"Goal: {student.target_goal}"]
        if target_skill_ids:
            query_parts.append(f"Skills: {', '.join(target_skill_ids)}")
        if difficulty:
            query_parts.append(f"Difficulty: {difficulty}")
        if pref_formats:
            query_parts.append(f"Formats: {', '.join(pref_formats)}")
        rag_query = ". ".join(query_parts)

        # Keep vector/fallback retrieval strictly inside RAGEngine
        candidates = self.rag.retrieve_resources(
            query=rag_query,
            skill_ids=target_skill_ids,
            preferred_formats=pref_formats or None,
            top_k=max(limit * 2, limit),
        )
        if difficulty:
            diff_lower = difficulty.strip().lower()
            candidates = [c for c in candidates if (c.get("difficulty") or "").lower() == diff_lower]

        items: list[dict[str, Any]] = []
        for c in candidates[:limit]:
            sid = c["skill_id"]
            gap = gap_map.get(sid)
            reasons: list[str] = []
            if gap:
                reasons.append(
                    f"Targets skill gap in '{sid}' (score {gap['current_score']} vs target {gap['target_score']})"
                )
            elif skill_id:
                reasons.append(f"Matches requested skill '{sid}'")
            if pref_formats and any(
                p.lower() in (c.get("source_type") or "").lower() or p.lower() in (c.get("title") or "").lower()
                for p in pref_formats
            ):
                reasons.append("Matches preferred learning format")
            if c.get("difficulty"):
                reasons.append(f"Difficulty: {c['difficulty']}")
            if c.get("similarity") is not None:
                reasons.append(f"Semantic similarity: {round(float(c['similarity']), 3)}")
            if not reasons:
                reasons.append("Relevant to your target goal")

            items.append(
                {
                    **c,
                    "rationale": "; ".join(reasons) + ".",
                }
            )

        return {
            "student_id": student.student_id,
            "target_goal": student.target_goal,
            "preferred_formats": pref_formats,
            "total": len(items),
            "items": items,
        }
