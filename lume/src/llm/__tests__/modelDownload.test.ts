jest.mock('../model', () => ({ downloadModel: jest.fn(), isModelReady: jest.fn(() => false) }));
import { downloadModel, isModelReady } from '../model';
import { cancelDownload, markModelDeleted, getDownloadState, startDownload } from '../modelDownload';

test('progress is module state; cancel aborts without an error; failure surfaces', async () => {
  (downloadModel as jest.Mock).mockImplementationOnce((onP, signal) => new Promise((_, rej) => { onP(0.5); signal.addEventListener('abort', () => rej(new Error('aborted'))); }));
  const p = startDownload();
  expect(getDownloadState().progress).toBe(0.5);
  cancelDownload(); await p;
  expect(getDownloadState()).toEqual({ progress: null, error: null, ready: false });
  (downloadModel as jest.Mock).mockRejectedValueOnce(new Error('boom'));
  await startDownload();
  expect(getDownloadState()).toEqual({ progress: null, error: 'boom', ready: false });
});

test('ready is store state: set on completion (even with no mounted row) and cleared on delete', async () => {
  (downloadModel as jest.Mock).mockImplementationOnce(async () => { (isModelReady as jest.Mock).mockReturnValue(true); });
  await startDownload();
  expect(getDownloadState().ready).toBe(true);
  (isModelReady as jest.Mock).mockReturnValue(false);
  markModelDeleted();
  expect(getDownloadState().ready).toBe(false);
});
