import { describe, expect, it } from 'vitest';
import { appendResult, VoiceTurn, joinTranscript, normalizeTranscript } from './voiceTurn';

describe('voiceTurn', () => {
  it('keeps interim out of submitted text', () => {
    const turn = new VoiceTurn();
    turn.seed = 'بس';
    turn.finals = 'کن';
    turn.interim = 'لطفا';
    expect(turn.partialText()).toBe('بس کن لطفا');
    expect(turn.finalText()).toBe('بس کن');
  });

  it('resets every text/result field', () => {
    const turn = new VoiceTurn();
    turn.seed = 'یک';
    turn.finals = 'دو';
    turn.interim = 'سه';
    turn.seedRange = { start: 0, end: 1 };
    turn.submitted = true;
    turn.resultBase = 4;
    turn.reset(9);
    expect(turn.partialText()).toBe('');
    expect(turn.finalText()).toBe('');
    expect(turn.seedRange).toBeNull();
    expect(turn.submitted).toBe(false);
    expect(turn.resultBase).toBe(9);
  });

  it('replaces an interruption seed without duplication', () => {
    const turn = new VoiceTurn();
    turn.seed = 'بس';
    turn.finals = '';
    turn.seedRange = { start: 0, end: 1 };
    turn.replaceSeed('بس کن');
    expect(turn.seed).toBe('بس کن');
    expect(turn.seedRange).toBeNull();
    expect(turn.finalText()).toBe('بس کن');
  });

  it('normalizes whitespace and joins overlap safely', () => {
    expect(normalizeTranscript('  سلام   دنیا  ')).toBe('سلام دنیا');
    expect(joinTranscript('سلام', 'دنیا')).toBe('سلام دنیا');
    expect(joinTranscript('سلام', 'سلام دنیا')).toBe('سلام دنیا');
    expect(joinTranscript('سلام دنیا', 'دنیا')).toBe('سلام دنیا');
    // Cumulative results must not lose a repeated prefix word.
    expect(appendResult('سلام', 'سلامت باشید')).toBe('سلام سلامت باشید');
  });
});
