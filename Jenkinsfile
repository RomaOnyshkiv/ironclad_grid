// Ironclad Grid: build, test and deploy a release branch on the Raspberry Pi.
//
// How it is used
//   1. Cut a release:  npm run release:branch -- --push   → release/R-{mm}-{dd}-{n}
//   2. In Jenkins: "Build with Parameters" → pick the branch from RELEASE_BRANCH
//      (the list only shows release/R-* branches) → Build.
//   3. All stages green → the game is deployed to DEPLOY_DIR and the service restarted.
//
// Prerequisites (set up outside this project; see deploy/README.md):
//   - Job type: Pipeline, "Pipeline script from SCM", Git repo of this project,
//     branch specifier */main (the Jenkinsfile is read from main; the selected
//     release branch is checked out by the Checkout stage).
//   - Plugins: Pipeline, Git, Git Parameter (for the branch list), JUnit, Timestamper.
//   - Agent: the Pi itself (Linux ARM64) with Node.js 24 LTS and npm on PATH.
//   - E2E browser: Playwright's Chromium (installed by the Install stage) plus its
//     system libraries (`sudo npx playwright install-deps chromium` once), or set
//     CHROMIUM_PATH (e.g. /usr/bin/chromium from `apt install chromium`) on the
//     node/job to use the system browser instead.
//   - DEPLOY_DIR (default /opt/ironclad) writable by the jenkins user, the ironclad
//     systemd unit installed, and a sudoers rule allowing only:
//       jenkins ALL=(root) NOPASSWD: /usr/bin/systemctl restart ironclad
//   - First run: Jenkins learns the RELEASE_BRANCH parameter from this file on the
//     first build, which stops at Validate ("no branch selected"). That is expected.
//
// Validate this file against a Jenkins instance: JENKINS_URL=… scripts/lint-jenkinsfile.sh

pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timeout(time: 45, unit: 'MINUTES')
  }

  parameters {
    gitParameter(
      name: 'RELEASE_BRANCH',
      type: 'PT_BRANCH',
      branchFilter: 'origin/(release/R-.*)',
      defaultValue: '',
      sortMode: 'DESCENDING_SMART',
      selectedValue: 'TOP',
      quickFilterEnabled: true,
      description: 'Release branch to build and deploy (release/R-{mm}-{dd}-{n})'
    )
  }

  environment {
    // Must match SPEC.md and scripts/create-release-branch.sh (checked by a unit test).
    RELEASE_PATTERN = '^release/R-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])-(0|[1-9][0-9]*)$'
    // E2E runs on its own port so it never clashes with the live game on 8000.
    E2E_PORT = '8099'
    DEPLOY_DIR = '/opt/ironclad'
    CI = 'true'
  }

  stages {
    stage('Validate') {
      steps {
        script {
          def branch = (params.RELEASE_BRANCH ?: '').trim().replaceFirst(/^origin\//, '')
          if (!branch) {
            error('No RELEASE_BRANCH selected. (The first build after creating the job only registers the parameter.)')
          }
          if (!(branch ==~ env.RELEASE_PATTERN)) {
            error("'${branch}' is not a release branch (expected release/R-{mm}-{dd}-{n}).")
          }
          env.BRANCH_TO_BUILD = branch
          env.RELEASE_NAME = branch.replaceFirst(/^release\//, '')
          currentBuild.displayName = "#${env.BUILD_NUMBER} ${env.RELEASE_NAME}"
        }
      }
    }

    stage('Checkout') {
      steps {
        deleteDir()
        checkout([
          $class: 'GitSCM',
          branches: [[name: "refs/heads/${env.BRANCH_TO_BUILD}"]],
          userRemoteConfigs: scm.userRemoteConfigs,
        ])
      }
    }

    stage('Install') {
      steps {
        sh 'node --version && npm --version'
        sh 'npm ci --no-audit --no-fund'
        sh '''
          if [ -n "${CHROMIUM_PATH:-}" ]; then
            echo "Using system Chromium at $CHROMIUM_PATH"
          else
            npx playwright install chromium
          fi
        '''
      }
    }

    stage('Typecheck') {
      steps {
        sh 'npm run typecheck'
      }
    }

    stage('Lint') {
      steps {
        sh 'npm run lint'
        sh 'npm run format:check'
      }
    }

    stage('Unit + integration') {
      steps {
        sh 'npm run test:coverage -- --reporter=default --reporter=junit --outputFile.junit=reports/unit-junit.xml'
        sh 'npm run test:scripts'
      }
    }

    stage('Build') {
      steps {
        // RELEASE_NAME (e.g. R-12-19-0) ends up in the client footer and in /health.
        sh 'npm run build'
      }
    }

    stage('E2E') {
      steps {
        sh 'npx playwright test'
      }
    }

    stage('Deploy') {
      steps {
        // Local mode (PI_HOST unset): Jenkins runs on the Pi itself.
        sh 'SKIP_BUILD=1 npm run deploy'
      }
    }
  }

  post {
    always {
      // Reports live outside Playwright's test-results/, which it wipes on each run.
      junit(testResults: 'reports/*.xml', allowEmptyResults: true)
      archiveArtifacts(
        artifacts: 'coverage/**, playwright-report/**',
        allowEmptyArchive: true,
        fingerprint: false
      )
    }
    success {
      echo "Deployed ${env.RELEASE_NAME} to ${env.DEPLOY_DIR}"
    }
    cleanup {
      deleteDir()
    }
  }
}
