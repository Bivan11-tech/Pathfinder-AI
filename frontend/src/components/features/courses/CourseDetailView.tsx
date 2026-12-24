"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Circle, GraduationCap } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/queryKeys";
import { getSkillLabel } from "@/lib/constants/skillMeta";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function CourseDetailView({ courseCode }: { courseCode: string }) {
  const { user, status } = useAuth();
  const studentId = status === "authenticated" && user?.role !== "admin" ? user?.student_id : null;

  const courseQuery = useQuery({
    queryKey: queryKeys.courses.detail(courseCode),
    queryFn: () => api.courses.detail(courseCode),
  });

  const eligibleQuery = useQuery({
    queryKey: queryKeys.eligibleCourses(studentId ?? "", null),
    queryFn: () => api.students.eligibleCourses(studentId!),
    enabled: Boolean(studentId),
  });

  if (courseQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (courseQuery.isError || !courseQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link href="/courses">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to catalog
          </Link>
        </Button>
        <Alert variant="danger" title="Course not found">
          Could not load course <span className="font-mono">{courseCode}</span>.
        </Alert>
      </div>
    );
  }

  const course = courseQuery.data;
  const completedSet = new Set(eligibleQuery.data?.completed_course_codes ?? []);
  const eligibleSet = new Set((eligibleQuery.data?.items ?? []).map((c) => c.course_code));

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/courses">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to catalog
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary" className="font-mono text-sm">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                {course.course_code}
              </Badge>
              <Badge variant="neutral">{course.course_type}</Badge>
              <Badge variant="default">{course.department}</Badge>
              <Badge variant="default" className="font-mono">
                {course.credits} credits
              </Badge>
              <Badge variant="default">{course.mode}</Badge>
              {course.semester_offered ? (
                <Badge variant="default">{course.semester_offered} sem</Badge>
              ) : null}
            </div>

            {studentId && eligibleQuery.data ? (
              completedSet.has(course.course_code) ? (
                <Badge variant="neutral">Completed</Badge>
              ) : eligibleSet.has(course.course_code) ? (
                <Badge variant="primary">Eligible for you</Badge>
              ) : (
                <Badge variant="warning">Not in eligible list</Badge>
              )
            ) : null}
          </div>
          <CardTitle className="mt-2 text-2xl tracking-[-0.02em]">{course.title}</CardTitle>
          <CardDescription>
            Course metadata from public endpoint <span className="font-mono">GET /api/courses/{course.course_code}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <h2 className="text-xs font-medium tracking-wide text-[var(--text-muted)] uppercase">
              Syllabus Summary
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-primary)]">
              {course.syllabus_text}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Prerequisites</CardTitle>
            <CardDescription>
              Required courses checked against your completed courses on the server.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {course.prerequisites.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No prerequisites required.</p>
            ) : (
              course.prerequisites.map((pr) => {
                const isMet = studentId ? completedSet.has(pr.prereq_course_code) : false;
                return (
                  <div
                    key={`${pr.prereq_course_code}-${pr.logic_group}`}
                    className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      {isMet ? (
                        <CheckCircle2
                          className="h-4 w-4 text-[var(--brand-primary)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                      )}
                      <Link
                        href={`/courses/${encodeURIComponent(pr.prereq_course_code)}`}
                        className="font-mono font-medium text-[var(--brand-primary)] hover:underline"
                      >
                        {pr.prereq_course_code}
                      </Link>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="default" className="font-mono text-[10px]">
                        {pr.logic_group}
                      </Badge>
                      {studentId && eligibleQuery.data ? (
                        <Badge variant={isMet ? "primary" : "neutral"} className="text-[10px]">
                          {isMet ? "Completed" : "Not completed"}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Skills Covered</CardTitle>
            <CardDescription>
              Completing this course satisfies prerequisites but does not verify skill mastery.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {course.skills.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No skill mappings recorded for this course.
              </p>
            ) : (
              course.skills.map((sk) => (
                <div
                  key={sk.skill_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      {sk.name || getSkillLabel(sk.skill_id)}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">{sk.category}</p>
                  </div>
                  <Badge variant="primary" className="text-[11px]">
                    {sk.coverage_level}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
