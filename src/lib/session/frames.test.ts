import { describe, expect, it } from 'vitest';

import {
  addFrame,
  clamp,
  frameTransformStyle,
  normalizeFrame,
  PAN_MAX,
  PAN_MIN,
  removeFrame,
  replaceFrame,
  updateFrameTransform,
  ZOOM_MAX
} from './frames';
import type { Frame } from './types';

function frame(overrides: Partial<Frame> = {}): Frame {
  return {
    id: 'f1',
    source: 'upload',
    url: 'blob:local-1',
    name: 'foto-1.png',
    zoom: 1,
    panX: 0,
    panY: 0,
    ...overrides
  };
}

describe('clamp', () => {
  it('membatasi nilai ke rentang', () => {
    expect(clamp(5, 1, 3)).toBe(3);
    expect(clamp(-5, 1, 3)).toBe(1);
    expect(clamp(2, 1, 3)).toBe(2);
  });

  it('memakai batas bawah untuk nilai bukan angka', () => {
    expect(clamp(Number.NaN, 1, 3)).toBe(1);
  });
});

describe('normalizeFrame', () => {
  it('membatasi zoom dan geser', () => {
    const normalized = normalizeFrame(frame({ zoom: 9, panX: 200, panY: -200 }));
    expect(normalized.zoom).toBe(ZOOM_MAX);
    expect(normalized.panX).toBe(PAN_MAX);
    expect(normalized.panY).toBe(PAN_MIN);
  });
});

describe('addFrame', () => {
  it('menambahkan frame baru', () => {
    const frames = addFrame([], frame());
    expect(frames).toHaveLength(1);
    expect(frames[0]?.id).toBe('f1');
  });

  it('menolak frame melebihi batas', () => {
    const existing = Array.from({ length: 4 }, (_, index) =>
      frame({ id: `f${index}`, url: `blob:${index}` })
    );
    const frames = addFrame(existing, frame({ id: 'extra' }));
    expect(frames).toHaveLength(4);
    expect(frames.some((item) => item.id === 'extra')).toBe(false);
  });
});

describe('replaceFrame', () => {
  it('mengganti satu frame tanpa mengubah frame lain', () => {
    const first = frame({ id: 'a', url: 'blob:a' });
    const second = frame({ id: 'b', url: 'blob:b' });
    const next = frame({ id: 'baru', url: 'blob:baru', name: 'baru.png' });
    const frames = replaceFrame([first, second], 'b', next);

    expect(frames[0]).toEqual(first);
    expect(frames[1]?.id).toBe('b');
    expect(frames[1]?.url).toBe('blob:baru');
    expect(frames[1]?.name).toBe('baru.png');
  });
});

describe('removeFrame', () => {
  it('menghapus frame berdasarkan id', () => {
    const frames = removeFrame([frame({ id: 'a' }), frame({ id: 'b' })], 'a');
    expect(frames.map((item) => item.id)).toEqual(['b']);
  });
});

describe('updateFrameTransform', () => {
  it('hanya mengubah frame yang dipilih', () => {
    const frames = updateFrameTransform(
      [frame({ id: 'a' }), frame({ id: 'b' })],
      'a',
      { zoom: 2, panX: 25 }
    );

    expect(frames[0]?.zoom).toBe(2);
    expect(frames[0]?.panX).toBe(25);
    expect(frames[1]?.zoom).toBe(1);
    expect(frames[1]?.panX).toBe(0);
  });

  it('membatasi nilai transform', () => {
    const frames = updateFrameTransform([frame()], 'f1', { zoom: 99, panY: -99 });
    expect(frames[0]?.zoom).toBe(ZOOM_MAX);
    expect(frames[0]?.panY).toBe(PAN_MIN);
  });
});

describe('frameTransformStyle', () => {
  it('menghasilkan transform CSS dari nilai frame', () => {
    expect(frameTransformStyle(frame({ zoom: 1.5, panX: 10, panY: -5 }))).toBe(
      'translate(10%, -5%) scale(1.5)'
    );
  });
});
