"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getSkillLabel, normalizeSkillId } from "@/lib/constants/skillMeta";
import type { SkillGapEntry, SkillProficiencyEntry } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ChartRow {
  skillId: string;
  label: string;
  current: number;
  target: number | null;
  gap: number | null;
  verified: boolean;
  maxReliability: number;
  evidenceCount: number;
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartRow }>;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs shadow-[var(--shadow-overlay)]">
      <p className="font-semibold text-[var(--text-primary)]">{row.label}</p>
      <div className="mt-1.5 space-y-1 text-[var(--text-secondary)]">
        <p className="tabular-nums">
          Current score:{" "}
          <span className="font-mono font-medium text-[var(--text-primary)]">
            {row.current}%
          </span>
        </p>
        {row.target !== null ? (
          <p className="tabular-nums">
            Goal target:{" "}
            <span className="font-mono font-medium text-[var(--text-primary)]">
              {row.target}%
            </span>
          </p>
        ) : null}
        <p className="tabular-nums">
          Provenance:{" "}
          <span
            className={
              row.verified
                ? "font-medium text-[var(--brand-primary)]"
                : "font-medium text-[var(--status-warning)]"
            }
          >
            {row.verified ? "Verified" : row.evidenceCount > 0 ? "Self-declared / unverified" : "Unassessed"}
          </span>
        </p>
        <p className="tabular-nums">
          Evidence rows: <span className="font-mono">{row.evidenceCount}</span> · max
          reliability <span className="font-mono">{row.maxReliability.toFixed(2)}</span>
        </p>
      </div>
    </div>
  );
}

export function SkillProficiencyChart({
  proficiencies,
  gaps,
}: {
  proficiencies: Record<string, SkillProficiencyEntry>;
  gaps: SkillGapEntry[];
}) {
  const rowMap = new Map<string, ChartRow>();

  for (const [rawId, entry] of Object.entries(proficiencies)) {
    const sid = normalizeSkillId(rawId);
    rowMap.set(sid, {
      skillId: sid,
      label: getSkillLabel(sid),
      current: Math.round(entry.score),
      target: null,
      gap: null,
      verified: entry.max_reliability >= 0.6,
      maxReliability: entry.max_reliability,
      evidenceCount: entry.evidence_count,
    });
  }

  for (const gap of gaps) {
    const sid = normalizeSkillId(gap.skill_id);
    const existing = rowMap.get(sid);
    if (existing) {
      existing.target = Math.round(gap.target_score);
      existing.gap = Math.round(gap.gap);
    } else {
      rowMap.set(sid, {
        skillId: sid,
        label: getSkillLabel(sid),
        current: Math.round(gap.current_score),
        target: Math.round(gap.target_score),
        gap: Math.round(gap.gap),
        verified: !gap.unverified,
        maxReliability: 0,
        evidenceCount: 0,
      });
    }
  }

  const data = Array.from(rowMap.values()).sort((a, b) => {
    const gapA = a.gap ?? 0;
    const gapB = b.gap ?? 0;
    if (gapB !== gapA) return gapB - gapA;
    return a.current - b.current;
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Skill Proficiencies & Gaps</CardTitle>
          <CardDescription>
            Compares recorded scores against target thresholds. Solid emerald indicates verified
            evidence (reliability &ge; 0.6); amber indicates self-declared or unverified.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="primary">Verified</Badge>
          <Badge variant="warning">Unverified / Gap</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
            No skill evidence or gap targets recorded yet. Diagnostic assessments (Phase 3)
            will populate verified baseline scores.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-[280px] w-full" role="img" aria-label="Skill proficiency bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  layout="vertical"
                  margin={{ top: 8, right: 24, left: 16, bottom: 8 }}
                >
                  <CartesianGrid
                    stroke="var(--border-default)"
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                    axisLine={{ stroke: "var(--border-default)" }}
                    tickLine={false}
                    unit="%"
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={165}
                    tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: "var(--bg-surface-muted)", opacity: 0.45 }} />
                  <ReferenceLine x={75} stroke="var(--text-muted)" strokeDasharray="4 4" />
                  <Bar dataKey="current" radius={[0, 6, 6, 0]} maxBarSize={22}>
                    {data.map((entry) => (
                      <Cell
                        key={entry.skillId}
                        fill={
                          entry.verified
                            ? "var(--brand-primary)"
                            : entry.evidenceCount > 0
                              ? "var(--status-warning)"
                              : "var(--border-strong)"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {data.slice(0, 6).map((row) => (
                <div
                  key={row.skillId}
                  className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {row.label}
                  </span>
                  <span className="shrink-0 font-mono text-[var(--text-secondary)] tabular-nums">
                    {row.current}%
                    {row.target !== null ? ` / ${row.target}%` : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
