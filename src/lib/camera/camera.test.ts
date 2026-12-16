import { describe, expect, it } from 'vitest';

import {
  buildVideoConstraints,
  classifyCameraError,
  remainingShots
} from './camera';

describe('remainingShots', () => {
  it('menghitung sisa jepretan', () => {
    expect(remainingShots(4, 0)).toBe(4);
    expect(remainingShots(4, 3)).toBe(1);
    expect(remainingShots(3, 4)).toBe(0);
  });
});

describe('buildVideoConstraints', () => {
  it('memakai facing mode yang dipilih tanpa audio', () => {
    const constraints = buildVideoConstraints('environment');
    expect(constraints.audio).toBe(false);
    expect(constraints.video).toMatchObject({
      facingMode: { ideal: 'environment' }
    });
  });
});

describe('classifyCameraError', () => {
  it('menganggap penolakan izin sebagai denied', () => {
    expect(classifyCameraError(new DOMException('ditolak', 'NotAllowedError'))).toBe('denied');
    expect(classifyCameraError({ name: 'SecurityError' })).toBe('denied');
  });

  it('menganggap kamera tidak tersedia sebagai unavailable', () => {
    expect(classifyCameraError(new DOMException('tidak ada', 'NotFoundError'))).toBe(
      'unavailable'
    );
    expect(classifyCameraError(new Error('lain'))).toBe('unavailable');
  });
});
