import { describe, expect, it } from 'vitest';
import { endpointProblem, newProvider } from './providers.js';

describe('provider settings (PLAN 7.6)', () => {
  it('a new cloud provider starts at the strictest data tier; Ollama is local', () => {
    expect(newProvider('anthropic', ' https://api.anthropic.com ')).toEqual({
      adapter: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      costTier: 'paid',
      dataTier: 'unknown',
    });
    expect(newProvider('ollama', 'http://127.0.0.1:11434', 'no-train').dataTier).toBe('local');
  });

  it('only a local endpoint may use plain http', () => {
    expect(endpointProblem('https://api.openai.com/v1')).toBeUndefined();
    expect(endpointProblem('http://127.0.0.1:8000/v1')).toBeUndefined();
    expect(endpointProblem('http://api.example.com/v1')).toMatch(/https/);
    expect(endpointProblem('not a url')).toMatch(/full URL/);
  });
});
