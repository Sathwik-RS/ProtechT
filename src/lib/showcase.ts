import { formatDivisionDisplayName } from './domain.ts';

export interface PublicDivision {
  id: string;
  name: string;
  slug: string;
  slugPath: string;
  shortDescription: string;
  description: string;
  focusAreas: string[];
  parentDivisionId: string | null;
  ancestorIds: string[];
  logoUrl?: string | null;
  bannerUrl?: string | null;
  accentColour?: string | null;
}

export interface PublicProjectSummary {
  id: string;
  projectId: string;
  divisionId: string;
  title: string;
  summary: string;
}

export interface PublicContentItem {
  sectionKey: string;
  title: string;
  body: string;
  isPublished: boolean;
}

export interface DivisionShowcaseGroup {
  division: PublicDivision;
  displayName: string;
  subDivisions: Array<{
    division: PublicDivision;
    breadcrumb: string;
  }>;
}

export function isDivisionPubliclyVisible(
  division: PublicDivision,
  byId: Map<string, PublicDivision>,
): boolean {
  // Hide descendants when any ancestor is absent from the published, active set.
  for (const ancestorId of division.ancestorIds) {
    if (!byId.has(ancestorId)) {
      return false;
    }
  }
  if (division.parentDivisionId && !byId.has(division.parentDivisionId)) {
    return false;
  }
  return true;
}

export function buildDivisionBreadcrumb(
  division: PublicDivision,
  byId: Map<string, PublicDivision>,
): string {
  const parts: string[] = [];
  for (const ancestorId of division.ancestorIds) {
    const ancestor = byId.get(ancestorId);
    if (ancestor) {
      parts.push(
        formatDivisionDisplayName(ancestor.name, ancestor.parentDivisionId === null),
      );
    }
  }
  parts.push(formatDivisionDisplayName(division.name, division.parentDivisionId === null));
  return parts.join(' / ');
}

export function organizeDivisionShowcase(divisions: PublicDivision[]): {
  groups: DivisionShowcaseGroup[];
  visibleById: Map<string, PublicDivision>;
  topLevelCount: number;
  subDivisionCount: number;
} {
  const byId = new Map<string, PublicDivision>();
  for (const d of divisions) {
    byId.set(d.id, d);
  }

  const visible = divisions.filter((d) => isDivisionPubliclyVisible(d, byId));
  const visibleById = new Map<string, PublicDivision>();
  for (const d of visible) {
    visibleById.set(d.id, d);
  }

  const topLevel = visible
    .filter((d) => d.parentDivisionId === null)
    .sort((a, b) => a.name.localeCompare(b.name));

  const subDivisions = visible
    .filter((d) => d.parentDivisionId !== null)
    .sort((a, b) => a.name.localeCompare(b.name));

  const groups: DivisionShowcaseGroup[] = topLevel.map((parent) => {
    const children = subDivisions
      .filter((child) => child.ancestorIds.includes(parent.id) || child.parentDivisionId === parent.id)
      .map((child) => ({
        division: child,
        breadcrumb: buildDivisionBreadcrumb(child, visibleById),
      }));

    return {
      division: parent,
      displayName: formatDivisionDisplayName(parent.name, true),
      subDivisions: children,
    };
  });

  return {
    groups,
    visibleById,
    topLevelCount: topLevel.length,
    subDivisionCount: subDivisions.length,
  };
}

export function resolvePublishedText(
  contentMap: Record<string, PublicContentItem>,
  key: string,
  fallback: string,
): string {
  const entry = contentMap[key];
  if (entry && entry.isPublished && entry.body.trim().length > 0) {
    return entry.body.trim();
  }
  return fallback;
}

export function resolvePublishedTitle(
  contentMap: Record<string, PublicContentItem>,
  key: string,
  fallback: string,
): string {
  const entry = contentMap[key];
  if (entry && entry.isPublished && entry.title.trim().length > 0) {
    return entry.title.trim();
  }
  return fallback;
}
