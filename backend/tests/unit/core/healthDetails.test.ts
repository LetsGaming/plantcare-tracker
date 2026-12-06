import { describe, expect, it } from 'vitest';
import { recognitionStatus } from '../../../src/core/middleware/healthRoutes';

describe('recognitionStatus', () => {
  const embedder = {};

  it('is loading until the load finished', () => {
    expect(recognitionStatus({ ready: false, embedder: null }, '/m.onnx')).toBe('loading');
  });

  it('is ready with an embedder', () => {
    expect(recognitionStatus({ ready: true, embedder }, '/m.onnx')).toBe('ready');
  });

  it('is failed when a configured model gave no embedder', () => {
    expect(recognitionStatus({ ready: true, embedder: null }, '/m.onnx')).toBe('failed');
  });

  it('is disabled when no model is configured', () => {
    expect(recognitionStatus({ ready: true, embedder: null }, null)).toBe('disabled');
  });
});
