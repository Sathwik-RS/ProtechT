import assert from 'node:assert/strict';
import test from 'node:test';
import {
  organizeDivisionShowcase,
  resolvePublishedText,
  resolvePublishedTitle,
} from './showcase.ts';
import type { PublicDivision } from './showcase.ts';

function makeDivision(partial: Partial<PublicDivision> & { id: string; name: string }): PublicDivision {
  return {
    slug: partial.id,
    slugPath: partial.id,
    shortDescription: '',
    description: '',
    focusAreas: [],
    parentDivisionId: null,
    ancestorIds: [],
    ...partial,
  };
}

test('organizeDivisionShowcase nests sub-divisions with parent breadcrumbs and formats top-level prefix', () => {
  const parent = makeDivision({ id: 'alpha', name: 'Alpha' });
  const child = makeDivision({
    id: 'beta',
    name: 'Beta Systems',
    parentDivisionId: 'alpha',
    ancestorIds: ['alpha'],
    slugPath: 'alpha/beta',
  });
  const grandchild = makeDivision({
    id: 'gamma',
    name: 'Gamma Unit',
    parentDivisionId: 'beta',
    ancestorIds: ['alpha', 'beta'],
    slugPath: 'alpha/beta/gamma',
  });

  const result = organizeDivisionShowcase([grandchild, parent, child]);
  assert.equal(result.topLevelCount, 1);
  assert.equal(result.subDivisionCount, 2);
  assert.equal(result.groups[0].displayName, 'ProTechT-Alpha');
  assert.equal(result.groups[0].subDivisions[0].breadcrumb, 'ProTechT-Alpha / Beta Systems');
  assert.equal(
    result.groups[0].subDivisions[1].breadcrumb,
    'ProTechT-Alpha / Beta Systems / Gamma Unit',
  );
});

test('organizeDivisionShowcase hides descendants when an ancestor is unpublished or missing', () => {
  const orphanChild = makeDivision({
    id: 'child',
    name: 'Hidden Child',
    parentDivisionId: 'unpublished-parent',
    ancestorIds: ['unpublished-parent'],
  });

  const result = organizeDivisionShowcase([orphanChild]);
  assert.equal(result.topLevelCount, 0);
  assert.equal(result.subDivisionCount, 0);
  assert.equal(result.groups.length, 0);
});

test('resolvePublishedText and Title fall back cleanly when content is missing or unpublished', () => {
  const map = {
    mission: { sectionKey: 'mission', title: 'Our Mission', body: 'Published mission.', isPublished: true },
    vision: { sectionKey: 'vision', title: 'Our Vision', body: 'Draft vision', isPublished: false },
  };
  assert.equal(resolvePublishedText(map, 'mission', '[Statement will be added later]'), 'Published mission.');
  assert.equal(resolvePublishedText(map, 'vision', '[Statement will be added later]'), '[Statement will be added later]');
  assert.equal(resolvePublishedTitle(map, 'home_hero', '[Headline]'), '[Headline]');
});
