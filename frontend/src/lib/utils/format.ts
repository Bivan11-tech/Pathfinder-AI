/**
 * Formatting and URL safety helpers.
 */

export function formatMinutes(totalMinutes: number | null | undefined): string {
  const safe = Number(totalMinutes ?? 0);
  if (!Number.isFinite(safe) || safe <= 0) return "0m";
  const rounded = Math.round(safe);
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatActivityTypeLabel(activityType: string): string {
  switch (activityType) {
    case "resource_opened":
      return "Opened";
    case "learning_started":
      return "Started";
    case "learning_completed":
      return "Completed";
    default:
      return activityType.replace(/_/g, " ");
  }
}

/**
 * Only allow http/https external URLs to prevent javascript:/data: XSS links.
 */
export function getSafeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extract course codes from StudentProfile.completed_courses (supports string or {code, grade}).
 */
export function extractCompletedCourseCodes(
  raw: Array<string | { code: string; grade?: string }> | null | undefined,
): Set<string> {
  if (!raw) return new Set();
  const result = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      result.add(item.trim());
    } else if (item && typeof item === "object" && typeof item.code === "string") {
      result.add(item.code.trim());
    }
  }
  return result;
}
