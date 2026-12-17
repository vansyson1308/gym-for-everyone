/**
 * Jest runs every pure-TypeScript project on Node (no React Native runtime).
 * See docs/adr/0002-repo-layout-storage-audio.md.
 */
const moduleNameMapper = {
  '^@gfe/(core|coach|session|tokens|avatar)$': '<rootDir>/packages/$1/src',
};

const nodeProject = (displayName, roots) => ({
  displayName,
  rootDir: __dirname,
  roots,
  testEnvironment: 'node',
  moduleNameMapper,
  testMatch: ['**/__tests__/**/*.test.ts'],
  modulePathIgnorePatterns: [
    '<rootDir>/example/node_modules',
    '<rootDir>/lib/',
    '/\\.venv/',
  ],
});

module.exports = {
  projects: [
    nodeProject('core', ['<rootDir>/packages/core']),
    nodeProject('coach', ['<rootDir>/packages/coach']),
    nodeProject('session', ['<rootDir>/packages/session']),
    nodeProject('tokens', ['<rootDir>/packages/tokens']),
    nodeProject('avatar', ['<rootDir>/packages/avatar']),
    nodeProject('content', ['<rootDir>/content']),
    nodeProject('tools', ['<rootDir>/tools']),
    nodeProject('fixtures', ['<rootDir>/fixtures']),
    nodeProject('app', ['<rootDir>/example/src']),
    nodeProject('web-demo', ['<rootDir>/apps/web-demo/src']),
  ],
  collectCoverageFrom: [
    'packages/*/src/**/*.ts',
    'tools/**/*.ts',
    'example/src/i18n/**/*.ts',
    '!**/__tests__/**',
  ],
};
