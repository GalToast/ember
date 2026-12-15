import { storageHealth, noteStorageWrite } from '../src/lib/storage-health';

describe('storageHealth diagnostics', () => {
  beforeEach(() => {
    storageHealth.set({ failed: false });
  });

  test('noteStorageWrite(false) sets failed flag', () => {
    noteStorageWrite(false);
    expect(storageHealth.get().failed).toBe(true);
  });

  test('noteStorageWrite(true) resets failed flag', () => {
    noteStorageWrite(false);
    expect(storageHealth.get().failed).toBe(true);
    noteStorageWrite(true);
    expect(storageHealth.get().failed).toBe(false);
  });
});