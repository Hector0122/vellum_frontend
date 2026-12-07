/* global jest */
// Native modules the App smoke test (__tests__/App.test.tsx) pulls in.
import 'react-native-gesture-handler/jestSetup';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn(() => Promise.resolve(false)),
  setGenericPassword: jest.fn(() => Promise.resolve(true)),
  resetGenericPassword: jest.fn(() => Promise.resolve(true)),
  ACCESSIBLE: {},
}));
jest.mock('react-native-blob-util', () => ({
  fs: {
    dirs: { DocumentDir: '/docs' },
    exists: jest.fn(() => Promise.resolve(false)),
    isDir: jest.fn(() => Promise.resolve(true)),
    mkdir: jest.fn(() => Promise.resolve()),
    cp: jest.fn(() => Promise.resolve()),
    unlink: jest.fn(() => Promise.resolve()),
    readFile: jest.fn(() => Promise.resolve('')),
  },
  config: jest.fn(() => ({ fetch: jest.fn() })),
  fetch: jest.fn(),
  wrap: jest.fn(),
}));
jest.mock('react-native-readium', () => ({ ReadiumView: () => null }));
jest.mock('react-native-pdf', () => () => null);
jest.mock('@react-native-documents/picker', () => ({ pick: jest.fn(), types: {} }));
jest.mock('react-native-config', () => ({}));
