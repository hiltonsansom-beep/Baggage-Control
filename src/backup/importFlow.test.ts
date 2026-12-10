import { describe, expect, it } from 'vitest';
import { NOW, seedFixture } from '../test/fixture';
import { parseBackup } from './format';
import { IMPORT_START, importFlow, type ImportEvent, type ImportState } from './importFlow';

const valid = parseBackup(JSON.stringify(seedFixture()), NOW);
const invalid = parseBackup('{ not json', NOW);
if (!valid.ok) throw new Error('The fixture should be a valid backup');

const chosen = (phoneHasData: boolean): ImportEvent => ({ type: 'fileChosen', fileName: 'backup.json', result: valid, phoneHasData });
const run = (events: ImportEvent[], from: ImportState = IMPORT_START) => events.reduce(importFlow, from);

describe('import screen: choosing a file and seeing its counts', () => {
  it('starts by asking for a file', () => {
    expect(IMPORT_START).toEqual({ step: 'choose' });
  });

  it('shows the record counts from the chosen file', () => {
    const state = run([chosen(true)]);
    if (state.step !== 'offerExport') throw new Error(`Expected the export offer, got ${state.step}`);
    expect(state.file.fileName).toBe('backup.json');
    expect(state.file.counts).toEqual(valid.counts);
    expect(state.file.counts).toMatchObject({ categories: 3, tags: 5, masterItems: 9, taskTemplates: 5, trips: 0 });
  });

  it('a file that is not a valid backup says why and replaces nothing', () => {
    const state = run([{ type: 'fileChosen', fileName: 'notes.txt', result: invalid, phoneHasData: true }]);
    expect(state).toMatchObject({ step: 'invalid', fileName: 'notes.txt' });
    if (state.step === 'invalid') expect(state.errors[0]).toContain('not valid JSON');
    // Replace is ignored here: only the confirmation step can start an import.
    expect(importFlow(state, { type: 'replace' })).toBe(state);
  });
});

describe('import screen: the offer to export the current data first', () => {
  it('is made when the phone holds data, before anything can be replaced', () => {
    const offer = run([chosen(true)]);
    expect(offer.step).toBe('offerExport');
    // Tapping Replace is not possible from the offer: it needs the confirmation step.
    expect(importFlow(offer, { type: 'replace' })).toBe(offer);
  });

  it('after exporting, moves on to the confirmation, noting the export', () => {
    expect(run([chosen(true), { type: 'exported' }])).toMatchObject({ step: 'confirm', exported: true });
  });

  it('can be declined with Skip, which also moves on to the confirmation', () => {
    expect(run([chosen(true), { type: 'skipExport' }])).toMatchObject({ step: 'confirm', exported: false });
  });

  it('is skipped when the phone holds no data, as there is nothing to export', () => {
    expect(run([chosen(false)])).toMatchObject({ step: 'confirm', exported: false });
  });

  it('can be left with Cancel, which replaces nothing', () => {
    expect(run([chosen(true), { type: 'cancel' }])).toEqual({ step: 'choose' });
  });
});

describe('import screen: confirmation before replacing everything', () => {
  it('replaces only once the user confirms', () => {
    const confirm = run([chosen(true), { type: 'skipExport' }]);
    expect(confirm.step).toBe('confirm');
    const importing = importFlow(confirm, { type: 'replace' });
    expect(importing).toMatchObject({ step: 'importing' });
  });

  it('Cancel at the confirmation goes back to choosing a file, and nothing is replaced', () => {
    expect(run([chosen(true), { type: 'exported' }, { type: 'cancel' }])).toEqual({ step: 'choose' });
  });

  it('there is no way to start the import that skips the confirmation', () => {
    const notConfirm: ImportState[] = [
      IMPORT_START,
      run([chosen(true)]),
      run([{ type: 'fileChosen', fileName: 'x', result: invalid, phoneHasData: true }]),
      { step: 'done', counts: valid.counts },
      { step: 'failed', message: 'x' },
    ];
    for (const state of notConfirm) expect(importFlow(state, { type: 'replace' })).toBe(state);
  });
});

describe('import screen: reporting the result', () => {
  const importing = run([chosen(true), { type: 'skipExport' }, { type: 'replace' }]);

  it('reports the counts imported when it succeeds', () => {
    expect(importFlow(importing, { type: 'importSucceeded' })).toEqual({ step: 'done', counts: valid.counts });
  });

  it('reports a failure in plain words, saying the data on the phone is unchanged, and shows no technical text', () => {
    const failed = importFlow(importing, { type: 'importFailed', error: new DOMException('Key already exists', 'ConstraintError') });
    expect(failed).toMatchObject({ step: 'failed' });
    if (failed.step === 'failed') {
      expect(failed.message).toContain('the data on this phone is unchanged');
      expect(failed.message).not.toContain('ConstraintError');
      expect(failed.message).not.toContain('Key already exists');
    }
  });

  it('reports a full phone as storage being full, with a suggestion to export a backup, and says the data is unchanged', () => {
    const failed = importFlow(importing, { type: 'importFailed', error: new DOMException('The quota has been exceeded.', 'QuotaExceededError') });
    expect(failed.step).toBe('failed');
    if (failed.step === 'failed') {
      expect(failed.message).toContain('storage is full');
      expect(failed.message).toContain('export a backup');
      expect(failed.message).toContain('the data on this phone is unchanged');
    }
  });

  it('a failed import can be followed by choosing another file, and replaces nothing until confirmed', () => {
    const failed = importFlow(importing, { type: 'importFailed', error: new Error('x') });
    expect(importFlow(failed, { type: 'replace' })).toBe(failed);
    expect(importFlow(failed, chosen(true))).toMatchObject({ step: 'offerExport' });
  });

  it('ignores Cancel and a new file while the import is running', () => {
    expect(importFlow(importing, { type: 'cancel' })).toBe(importing);
    expect(importFlow(importing, chosen(true))).toBe(importing);
  });
});
