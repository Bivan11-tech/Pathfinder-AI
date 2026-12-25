/**
 * Verified canonical skill metadata & legacy alias normalization.
 * Backend seeded skills: backend/data/courses.json
 * Legacy aliases & extra goal keys: backend/app/services/deterministic_engine.py
 */

export interface SkillMeta {
  skill_id: string;
  name: string;
  category: string;
  description: string;
  seeded: boolean;
}

export const SKILL_ALIASES: Record<string, string> = {
  dbms: "databases",
  linear_algebra: "linear_alg",
};

export const SEEDED_SKILLS: readonly SkillMeta[] = [
  {
    skill_id: "prog_fund",
    name: "Programming Fundamentals",
    category: "Programming",
    description: "Variables, control flow, functions, basic recursion.",
    seeded: true,
  },
  {
    skill_id: "discrete_math",
    name: "Discrete Mathematics",
    category: "Math",
    description: "Logic, set theory, combinatorics, graph theory.",
    seeded: true,
  },
  {
    skill_id: "dsa",
    name: "Data Structures & Algorithms",
    category: "Programming",
    description: "Trees, graphs, dynamic programming, complexity analysis.",
    seeded: true,
  },
  {
    skill_id: "databases",
    name: "Database Management Systems",
    category: "Systems",
    description: "Relational algebra, SQL, indexing, transactions.",
    seeded: true,
  },
  {
    skill_id: "os",
    name: "Operating Systems",
    category: "Systems",
    description: "Processes, threads, concurrency, memory management.",
    seeded: true,
  },
  {
    skill_id: "linear_alg",
    name: "Linear Algebra",
    category: "Math",
    description: "Vector spaces, eigenvalues, matrix decompositions.",
    seeded: true,
  },
  {
    skill_id: "ml_basics",
    name: "Machine Learning",
    category: "AI/ML",
    description: "Supervised/unsupervised learning, gradient descent.",
    seeded: true,
  },
] as const;

const EXTRA_GOAL_SKILL_LABELS: Record<string, { name: string; category: string }> = {
  probability_stats: { name: "Probability & Statistics", category: "Math" },
  research_methods: { name: "Research Methods", category: "Research" },
  polity_economics: { name: "Polity & Economics", category: "Humanities" },
  analytical_writing: { name: "Analytical Writing", category: "Communication" },
  product_design: { name: "Product Design", category: "Product" },
  business_basics: { name: "Business Basics", category: "Business" },
};

const SKILL_MAP = new Map<string, SkillMeta>(
  SEEDED_SKILLS.map((s) => [s.skill_id, s]),
);

export function normalizeSkillId(rawSkillId: string): string {
  const trimmed = rawSkillId.trim();
  return SKILL_ALIASES[trimmed] ?? trimmed;
}

export function getSkillLabel(rawSkillId: string): string {
  const canonical = normalizeSkillId(rawSkillId);
  const seeded = SKILL_MAP.get(canonical);
  if (seeded) return seeded.name;
  const extra = EXTRA_GOAL_SKILL_LABELS[canonical];
  if (extra) return extra.name;
  return canonical
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export const GOAL_OPTIONS = [
  {
    value: "SDE",
    label: "Software Engineering (SDE)",
    description: "Targets programming, DSA, databases, OS, and discrete math.",
  },
  {
    value: "Higher_Studies",
    label: "Higher Studies / Research",
    description: "Targets linear algebra, probability/stats, and research methods.",
  },
  {
    value: "UPSC",
    label: "UPSC / Civil Services",
    description: "Targets polity, economics, and analytical writing.",
  },
  {
    value: "Startup",
    label: "Startup / Product Builder",
    description: "Targets product design and business fundamentals.",
  },
] as const;

export const FORMAT_OPTIONS = [
  "short videos",
  "hands-on coding problems",
  "MIT_OCW",
  "NPTEL",
  "Practice_Set",
] as const;

export const BRANCH_OPTIONS = [
  "Computer Science & Engineering",
  "Electrical Engineering",
  "Electronics & Communication",
  "Mechanical Engineering",
  "Chemical Engineering",
  "Civil Engineering",
  "Mathematics & Computing",
  "Data Science",
  "Other",
] as const;

/**
 * Seeded defaults from backend/data/rules.json.
 * Note: There is currently no public GET /api/rules endpoint.
 */
export const SEEDED_ACADEMIC_RULE_DEFAULTS = {
  maxCreditsPerSem: 24,
  minCgpaMinor: 7.5,
  maxOnlineCredits: 6,
} as const;

export const SELF_DECLARED_WEIGHT = 0.3;
