import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const jenkinsfile = read('Jenkinsfile');

function patternFrom(text: string, re: RegExp, where: string): string {
  const match = re.exec(text);
  if (!match?.[1]) throw new Error(`release pattern not found in ${where}`);
  return match[1];
}

const PATTERNS = {
  'SPEC.md': patternFrom(read('SPEC.md'), /Validation regex: `([^`]+)`/, 'SPEC.md'),
  Jenkinsfile: patternFrom(jenkinsfile, /RELEASE_PATTERN = '([^']+)'/, 'Jenkinsfile'),
  'create-release-branch.sh': patternFrom(
    read('scripts/create-release-branch.sh'),
    /grep -Eq '(\^release[^']+)'/,
    'create-release-branch.sh',
  ),
};

describe('release branch pattern', () => {
  it('is identical in the spec, the Jenkinsfile and the release script', () => {
    expect(new Set(Object.values(PATTERNS)).size).toBe(1);
  });

  const re = new RegExp(PATTERNS.Jenkinsfile);
  it.each(['release/R-12-19-0', 'release/R-01-01-1', 'release/R-12-31-42'])(
    'accepts %s',
    (name) => {
      expect(re.test(name)).toBe(true);
    },
  );
  it.each([
    'main',
    'release/R-12-19',
    'release/R-13-01-0',
    'release/R-00-10-0',
    'release/R-12-32-0',
    'release/R-12-19-01',
    'release/R-1-5-0',
    'feature/R-12-19-0',
    'release/R-12-19-0-hotfix',
  ])('rejects %s', (name) => {
    expect(re.test(name)).toBe(false);
  });
});

describe('Jenkinsfile', () => {
  it('runs the spec’s stages in order, deploying last', () => {
    const stages = [...jenkinsfile.matchAll(/stage\('([^']+)'\)/g)].map((m) => m[1]);
    expect(stages).toEqual([
      'Validate',
      'Checkout',
      'Install',
      'Typecheck',
      'Lint',
      'Unit + integration',
      'Build',
      'E2E',
      'Deploy',
    ]);
  });

  it('offers only release branches in the build dropdown', () => {
    expect(jenkinsfile).toMatch(/gitParameter\(/);
    expect(jenkinsfile).toMatch(/name: 'RELEASE_BRANCH'/);
    expect(jenkinsfile).toMatch(/type: 'PT_BRANCH'/);
    expect(jenkinsfile).toContain("branchFilter: 'origin/(release/R-.*)'");
  });

  it('runs E2E on its own port and deploys locally with the existing build', () => {
    expect(jenkinsfile).toContain("E2E_PORT = '8099'");
    expect(jenkinsfile).toContain("sh 'SKIP_BUILD=1 npm run deploy'");
    expect(jenkinsfile).not.toMatch(/PI_HOST\s*[=:]/); // local mode: never set
  });

  it('names builds after the release and keeps reports where Playwright cannot wipe them', () => {
    expect(jenkinsfile).toContain(
      'currentBuild.displayName = "#${env.BUILD_NUMBER} ${env.RELEASE_NAME}"',
    );
    expect(jenkinsfile).toContain("junit(testResults: 'reports/*.xml'");
    expect(read('playwright.config.ts')).toContain("outputFile: 'reports/e2e-junit.xml'");
  });
});
