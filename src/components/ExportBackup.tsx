// The Export button, in Settings and in the import screen's export-first offer.
// The data is read ahead of time and kept current, so a tap opens the share
// sheet at once: iPhone only opens it straight after a tap, not after waiting
// for the database. The export itself is in src/backup/exportBackup.ts.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import {
  backupFile,
  exportMessage,
  readAllData,
  recordTotal,
  saveAndRecord,
  type SaveResult,
  type SaveTarget,
} from '../backup/exportBackup';
import { browserDateStore } from '../backup/lastExported';
import { db } from '../db/db';
import { exportFailureMessage } from '../storage/errors';

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Freed later rather than at once, so the browser has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function browserSaveTarget(): SaveTarget {
  return {
    canShare: typeof navigator.canShare === 'function' ? (data) => navigator.canShare(data) : undefined,
    share: typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined,
    download: downloadFile,
  };
}

export function ExportBackup({
  label = 'Export a backup',
  onFinished,
}: {
  label?: string;
  /**
   * Called once the file has been shared, downloaded or the share sheet closed.
   * By then the date of a successful export has been recorded (see saveAndRecord).
   */
  onFinished?: (result: SaveResult) => void;
}) {
  const data = useLiveQuery(() => readAllData(db), []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  function exportNow() {
    if (!data) return;
    setMessage(null);
    let file: File;
    try {
      file = backupFile(data);
    } catch (error) {
      setMessage({ text: exportFailureMessage(error), problem: true });
      return;
    }
    setBusy(true);
    // No await before this call: it opens the share sheet straight from the tap.
    saveAndRecord(file, browserSaveTarget(), browserDateStore())
      .then((result) => {
        setMessage({ text: exportMessage(result, file.name, recordTotal(data)), problem: false });
        onFinished?.(result);
      })
      .catch((error: unknown) => {
        setMessage({ text: exportFailureMessage(error), problem: true });
      })
      .finally(() => setBusy(false));
  }

  return (
    <div className="stack">
      <button type="button" className="button primary" disabled={!data || busy} onClick={exportNow}>
        {data ? label : 'Getting ready…'}
      </button>
      {message && (
        <p className={message.problem ? 'notice warn' : 'notice'} role={message.problem ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </div>
  );
}
