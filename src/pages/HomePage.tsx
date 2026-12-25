import { MouseEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, FolderKanban, Layers, Target } from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../contexts/AuthContext';
import { formatDivisionDisplayName } from '../lib/domain';
import { db } from '../lib/firebase';
import {
  organizeDivisionShowcase,
  PublicContentItem,
  PublicDivision,
  PublicProjectSummary,
  resolvePublishedText,
  resolvePublishedTitle,
} from '../lib/showcase';

export function HomePage() {
  const { authStatus, profile } = useAuth();
  const [contentMap, setContentMap] = useState<Record<string, PublicContentItem>>({});
  const [divisions, setDivisions] = useState<PublicDivision[]>([]);
  const [publicProjects, setPublicProjects] = useState<PublicProjectSummary[]>([]);
  const [loadingShowcase, setLoadingShowcase] = useState(true);

  useEffect(() => {
    document.title = 'ProTechT';
  }, []);

  // Live published public website content only (drafts stay strictly in Super Admin-only contentDrafts).
  useEffect(() => {
    const contentQuery = query(
      collection(db, 'websiteContent'),
      where('isPublished', '==', true),
      limit(20),
    );
    const unsubContent = onSnapshot(
      contentQuery,
      (snap) => {
        const next: Record<string, PublicContentItem> = {};
        for (const d of snap.docs) {
          const data = d.data() as PublicContentItem;
          next[data.sectionKey || d.id] = data;
        }
        setContentMap(next);
      },
      () => {
        setContentMap({});
      },
    );

    const divisionsQuery = query(
      collection(db, 'divisions'),
      where('isPublished', '==', true),
      where('isActive', '==', true),
      where('archivedAt', '==', null),
      limit(50),
    );
    const unsubDivisions = onSnapshot(
      divisionsQuery,
      (snap) => {
        const rows: PublicDivision[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            slug: String(data.slug || d.id),
            slugPath: String(data.slugPath || d.id),
            shortDescription: String(data.shortDescription || ''),
            description: String(data.description || ''),
            focusAreas: Array.isArray(data.focusAreas)
              ? data.focusAreas.filter((item): item is string => typeof item === 'string')
              : [],
            parentDivisionId:
              typeof data.parentDivisionId === 'string' ? data.parentDivisionId : null,
            ancestorIds: Array.isArray(data.ancestorIds)
              ? data.ancestorIds.filter((item): item is string => typeof item === 'string')
              : [],
            logoUrl: typeof data.logoUrl === 'string' ? data.logoUrl : null,
            bannerUrl: typeof data.bannerUrl === 'string' ? data.bannerUrl : null,
            accentColour: typeof data.accentColour === 'string' ? data.accentColour : null,
          };
        });
        setDivisions(rows);
        setLoadingShowcase(false);
      },
      (error) => {
        console.error('Published divisions listener failed:', error.message);
        setDivisions([]);
        setLoadingShowcase(false);
      },
    );

    const projectsQuery = query(
      collection(db, 'publicProjects'),
      where('isPublished', '==', true),
      limit(24),
    );
    const unsubProjects = onSnapshot(
      projectsQuery,
      (snap) => {
        const rows: PublicProjectSummary[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId || d.id),
            divisionId: String(data.divisionId || ''),
            title: String(data.title || ''),
            summary: String(data.summary || ''),
          };
        });
        setPublicProjects(rows);
      },
      (error) => {
        console.error('Published projects listener failed:', error.message);
        setPublicProjects([]);
      },
    );

    return () => {
      unsubContent();
      unsubDivisions();
      unsubProjects();
    };
  }, []);

  const showcase = useMemo(() => organizeDivisionShowcase(divisions), [divisions]);

  // A project summary is independently approved for public display. Do not hide it
  // when its owning division has not been published to the division showcase.
  const visibleProjects = publicProjects;

  const heroHeadline = resolvePublishedTitle(contentMap, 'home_hero', '[Headline]');
  const heroIntro = resolvePublishedText(
    contentMap,
    'home_hero',
    'ProTechT is an Indian-owned, multi-sector technology organisation structured to unite specialised engineering divisions under one disciplined framework.',
  );
  const aboutBody = resolvePublishedText(
    contentMap,
    'about',
    'ProTechT is currently developing its organisational identity, technical capabilities, and multi-sector structure. As divisions are established, each operates with dedicated focus under the shared standards of the parent organisation.',
  );
  const missionBody = resolvePublishedText(
    contentMap,
    'mission',
    '[Statement will be added later]',
  );
  const visionBody = resolvePublishedText(
    contentMap,
    'vision',
    '[Statement will be added later]',
  );

  const primaryActionTo =
    authStatus === 'active' && profile
      ? profile.systemRole === 'super_admin'
        ? '/admin'
        : '/employee/dashboard'
      : '/login';

  const primaryActionLabel =
    authStatus === 'active' && profile
      ? profile.systemRole === 'super_admin'
        ? 'Admin Console'
        : 'Dashboard'
      : 'Employee Login';

  const scrollToSection = (event: MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    event.preventDefault();
    const target = document.getElementById(sectionId);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth' });
    if (sectionId === 'main-content') {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  };

  return (
    <div className="min-h-screen bg-[#111614] text-[#E7EAE5] flex flex-col">
      <a
        href="#main-content"
        onClick={(e) => scrollToSection(e, 'main-content')}
        className="skip-link"
      >
        Skip to main content
      </a>

      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#111614]/95 backdrop-blur-sm border-b border-[#2E3834]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link to="/" aria-label="ProTechT Home" className="whitespace-nowrap shrink-0">
            <BrandMark />
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#AAB2AD]"
          >
            <a
              href="#about"
              onClick={(e) => scrollToSection(e, 'about')}
              className="hover:text-[#E7EAE5] transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#mission-vision"
              onClick={(e) => scrollToSection(e, 'mission-vision')}
              className="hover:text-[#E7EAE5] transition-colors whitespace-nowrap shrink-0"
            >
              Mission &amp; Vision
            </a>
            <a
              href="#divisions"
              onClick={(e) => scrollToSection(e, 'divisions')}
              className="hover:text-[#E7EAE5] transition-colors whitespace-nowrap shrink-0"
            >
              Divisions
            </a>
            <a
              href="#projects"
              onClick={(e) => scrollToSection(e, 'projects')}
              className="hover:text-[#E7EAE5] transition-colors whitespace-nowrap shrink-0"
            >
              Projects
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              to={primaryActionTo}
              className="inline-flex items-center justify-center px-4 py-2 bg-[#26372D] hover:bg-[#31473A] text-[#E7EAE5] text-sm font-medium border border-[#3B5244] transition-colors whitespace-nowrap shrink-0"
            >
              {primaryActionLabel}
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-[#2E3834]">
          <div className="max-w-6xl mx-auto px-6 py-20 lg:py-28 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-medium tracking-wide text-[#B49A57] mb-5">
                ProTechT
              </p>
              <h1
                className="font-display font-bold text-[#E7EAE5] leading-[1.05] tracking-tight mb-6"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)', textWrap: 'balance' }}
              >
                {heroHeadline}
              </h1>
              <p className="text-base text-[#AAB2AD] leading-relaxed max-w-xl mb-9">
                {heroIntro}
              </p>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5">
                <a
                  href="#divisions"
                  onClick={(e) => scrollToSection(e, 'divisions')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#26372D] hover:bg-[#31473A] text-[#E7EAE5] text-sm font-medium border border-[#3B5244] transition-colors whitespace-nowrap"
                >
                  Explore Divisions
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="#about"
                  onClick={(e) => scrollToSection(e, 'about')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-transparent hover:bg-[#202725] text-[#E7EAE5] text-sm font-medium border border-[#2E3834] transition-colors whitespace-nowrap"
                >
                  About ProTechT
                </a>
              </div>
            </div>

            {/* Abstract geometric technology visual */}
            <div className="lg:col-span-5 flex items-center justify-center">
              <div
                className="w-full h-full min-h-[260px] bg-[#202725] border border-[#2E3834] relative overflow-hidden flex items-center justify-center p-8"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 360 280"
                  className="w-full h-full max-w-[340px]"
                  fill="none"
                >
                  <defs>
                    <pattern id="pt-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                      <path d="M 24 0 L 0 0 0 24" stroke="#2E3834" strokeWidth="0.75" />
                    </pattern>
                  </defs>
                  <rect width="360" height="280" fill="url(#pt-grid)" />
                  <rect x="56" y="38" width="248" height="204" stroke="#3B5244" strokeWidth="1" />
                  <rect
                    x="92"
                    y="70"
                    width="176"
                    height="140"
                    fill="#26372D"
                    fillOpacity="0.45"
                    stroke="#B49A57"
                    strokeWidth="1"
                    strokeOpacity="0.7"
                  />
                  <line x1="180" y1="38" x2="180" y2="242" stroke="#2E3834" strokeWidth="1" />
                  <line x1="56" y1="140" x2="304" y2="140" stroke="#2E3834" strokeWidth="1" />
                  <rect
                    x="136"
                    y="106"
                    width="88"
                    height="68"
                    stroke="#E7EAE5"
                    strokeWidth="1"
                    strokeOpacity="0.45"
                  />
                  <rect x="168" y="128" width="24" height="24" fill="#B49A57" fillOpacity="0.85" />
                  <circle cx="92" cy="70" r="3" fill="#B49A57" />
                  <circle cx="268" cy="70" r="3" fill="#B49A57" />
                  <circle cx="92" cy="210" r="3" fill="#B49A57" />
                  <circle cx="268" cy="210" r="3" fill="#B49A57" />
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* About, Purpose & Ultimate Goal (Off-white band with high-contrast Gunmetal / Military Green text) */}
        <section id="about" className="bg-[#E7EAE5] text-[#202725] border-b border-[#CBD1C8]">
          <div className="max-w-6xl mx-auto px-6 py-20 space-y-14">
            <div className="max-w-3xl">
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#202725] mb-4">
                About ProTechT
              </h2>
              <p className="text-base text-[#26372D] leading-relaxed">
                {aboutBody}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 pt-8 border-t border-[#CBD1C8]">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 text-[#26372D]">
                  <Compass className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <h3 className="font-display text-2xl font-bold tracking-tight text-[#202725]">
                    Our Purpose
                  </h3>
                </div>
                <p className="text-sm text-[#26372D] leading-relaxed">
                  To serve as the unified parent organisation for specialised technology divisions
                  and sub-divisions—coordinating leadership, shared governance, and long-horizon
                  engineering initiatives as each sector matures.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2.5 text-[#26372D]">
                  <Target className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <h3 className="font-display text-2xl font-bold tracking-tight text-[#202725]">
                    Ultimate Goal
                  </h3>
                </div>
                <p className="text-sm text-[#26372D] leading-relaxed">
                  [Goal statement will be added later]
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Mission & Vision (Gunmetal Band) */}
        <section id="mission-vision" className="bg-[#202725] border-b border-[#2E3834]">
          <div className="max-w-6xl mx-auto px-6 py-20 grid grid-cols-1 md:grid-cols-2 gap-12">
            <div className="space-y-3">
              <p className="text-xs font-medium tracking-wide text-[#B49A57]">
                Guiding Direction
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                Our Mission
              </h2>
              <p className="text-base text-[#AAB2AD] leading-relaxed max-w-xl">
                {missionBody}
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-medium tracking-wide text-[#B49A57]">
                Long-Term Outlook
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                Our Vision
              </h2>
              <p className="text-base text-[#AAB2AD] leading-relaxed max-w-xl">
                {visionBody}
              </p>
            </div>
          </div>
        </section>

        {/* Divisions & Sub-Divisions Showcase (Live from Firestore) */}
        <section id="divisions" className="bg-[#111614] border-b border-[#2E3834]">
          <div className="max-w-6xl mx-auto px-6 py-20 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-[#B49A57] mb-2">
                  <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-medium tracking-wide">Organisation Structure</span>
                </div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Divisions &amp; Sub-Divisions
                </h2>
                <p className="text-sm text-[#AAB2AD] mt-2 leading-relaxed">
                  Published divisions and specialised sub-divisions operating under ProTechT.
                </p>
              </div>
              <p className="text-xs text-[#AAB2AD] tabular-nums whitespace-nowrap">
                {showcase.topLevelCount}{' '}
                {showcase.topLevelCount === 1 ? 'division' : 'divisions'} ·{' '}
                {showcase.subDivisionCount}{' '}
                {showcase.subDivisionCount === 1 ? 'sub-division' : 'sub-divisions'}
              </p>
            </div>

            {loadingShowcase ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-busy="true">
                <div className="h-44 bg-[#202725] border border-[#2E3834] animate-pulse" />
                <div className="h-44 bg-[#202725] border border-[#2E3834] animate-pulse" />
              </div>
            ) : showcase.groups.length === 0 ? (
              <div className="border border-[#2E3834] bg-[#202725] p-10 md:p-12">
                <h3 className="font-display text-2xl font-semibold text-[#E7EAE5] mb-2">
                  No published divisions yet
                </h3>
                <p className="text-sm text-[#AAB2AD] max-w-xl leading-relaxed">
                  ProTechT divisions and nested sub-divisions will be showcased here as they are
                  formally established and published.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {showcase.groups.map(({ division, displayName, subDivisions }) => (
                  <article
                    key={division.id}
                    className="border border-[#2E3834] bg-[#202725] flex flex-col overflow-hidden"
                  >
                    {division.bannerUrl ? (
                      <div className="h-36 w-full bg-[#191F1D] overflow-hidden border-b border-[#2E3834]">
                        <img
                          src={division.bannerUrl}
                          alt={`${displayName} banner`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : null}
                    <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                      <div className="space-y-3">
                        <h3 className="font-display text-2xl font-bold text-[#E7EAE5]">
                          {displayName}
                        </h3>
                        {division.shortDescription && (
                          <p className="text-sm text-[#AAB2AD] leading-relaxed">
                            {division.shortDescription}
                          </p>
                        )}
                        {division.focusAreas.length > 0 && (
                          <p className="text-xs text-[#AAB2AD]">
                            {division.focusAreas.join(' · ')}
                          </p>
                        )}
                      </div>

                      {subDivisions.length > 0 && (
                        <div className="pt-4 border-t border-[#2E3834] space-y-2">
                          <p className="text-xs font-medium text-[#B49A57]">
                            Sub-divisions ({subDivisions.length})
                          </p>
                          <ul className="space-y-1.5 text-sm text-[#E7EAE5]">
                            {subDivisions.map(({ division: sub, breadcrumb }) => (
                              <li key={sub.id} className="flex flex-col">
                                <span className="font-medium">{sub.name}</span>
                                <span className="text-xs text-[#AAB2AD]">{breadcrumb}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Published Projects Showcase (Live from Firestore) */}
        <section id="projects" className="bg-[#202725]">
          <div className="max-w-6xl mx-auto px-6 py-20 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-[#B49A57] mb-2">
                  <FolderKanban className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-medium tracking-wide">Public Portfolio</span>
                </div>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#E7EAE5]">
                  Published Projects
                </h2>
                <p className="text-sm text-[#AAB2AD] mt-2 leading-relaxed">
                  Approved public summaries of initiatives across active ProTechT divisions.
                </p>
              </div>
              <p className="text-xs text-[#AAB2AD] tabular-nums whitespace-nowrap">
                {visibleProjects.length}{' '}
                {visibleProjects.length === 1 ? 'project' : 'projects'}
              </p>
            </div>

            {visibleProjects.length === 0 ? (
              <div className="border border-[#2E3834] bg-[#111614] p-10 md:p-12">
                <h3 className="font-display text-2xl font-semibold text-[#E7EAE5] mb-2">
                  No published projects yet
                </h3>
                <p className="text-sm text-[#AAB2AD] max-w-xl leading-relaxed">
                  Project summaries approved for public release will appear here as division
                  programmes move forward.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {visibleProjects.map((project) => {
                  const owningDivision = project.divisionId
                    ? showcase.visibleById.get(project.divisionId)
                    : undefined;
                  const divisionLabel = owningDivision
                    ? formatDivisionDisplayName(
                        owningDivision.name,
                        owningDivision.parentDivisionId === null,
                      )
                    : '';

                  return (
                    <article
                      key={project.id}
                      className="border border-[#2E3834] bg-[#111614] p-6 space-y-3"
                    >
                      {divisionLabel && (
                        <p className="text-xs font-medium text-[#B49A57]">{divisionLabel}</p>
                      )}
                      <h3 className="font-display text-xl font-bold text-[#E7EAE5]">
                        {project.title}
                      </h3>
                      <p className="text-sm text-[#AAB2AD] leading-relaxed">{project.summary}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="bg-[#111614] border-t border-[#2E3834]">
        <div className="max-w-6xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4 text-xs text-[#AAB2AD]">
            <BrandMark size="sm" />
            <span aria-hidden="true">·</span>
            <span>© 2026 ProTechT</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#AAB2AD]">
            <a
              href="#about"
              onClick={(e) => scrollToSection(e, 'about')}
              className="hover:text-[#E7EAE5] transition-colors"
            >
              About
            </a>
            <a
              href="#mission-vision"
              onClick={(e) => scrollToSection(e, 'mission-vision')}
              className="hover:text-[#E7EAE5] transition-colors"
            >
              Mission &amp; Vision
            </a>
            <a
              href="#divisions"
              onClick={(e) => scrollToSection(e, 'divisions')}
              className="hover:text-[#E7EAE5] transition-colors"
            >
              Divisions
            </a>
            <a
              href="#projects"
              onClick={(e) => scrollToSection(e, 'projects')}
              className="hover:text-[#E7EAE5] transition-colors"
            >
              Projects
            </a>
            <Link to="/login" className="hover:text-[#E7EAE5] transition-colors">
              Employee Login
            </Link>
            <Link to="/reset-password" className="hover:text-[#E7EAE5] transition-colors">
              Password Reset
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
