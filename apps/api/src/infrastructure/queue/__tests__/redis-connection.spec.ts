import { describe, expect, it } from 'vitest';
import { bullPrefixOption, toBullConnection } from '../redis-connection';

describe('toBullConnection', () => {
  it('turns a plain redis:// URL into host and port, with no TLS', () => {
    expect(toBullConnection('redis://cache.internal:6380')).toEqual({
      host: 'cache.internal',
      port: 6380,
      username: undefined,
      password: undefined,
      db: undefined,
      tls: undefined,
      maxRetriesPerRequest: null,
    });
  });

  it('defaults the port', () => {
    expect(toBullConnection('redis://localhost').port).toBe(6379);
  });

  it('turns on TLS for rediss:// (managed Redis such as Upstash refuses plain connections)', () => {
    expect(toBullConnection('rediss://default:secret@eu1-x.upstash.io:6379').tls).toEqual({});
  });

  it('decodes percent-encoded credentials', () => {
    const connection = toBullConnection('redis://user:p%40ss%2Fword@host:6379');
    expect(connection.username).toBe('user');
    expect(connection.password).toBe('p@ss/word');
  });

  it('keeps the database index from the path', () => {
    expect(toBullConnection('redis://host:6379/2').db).toBe(2);
    expect(toBullConnection('redis://host:6379/').db).toBeUndefined();
  });

  it('never gives up on a command, which BullMQ requires of its connections', () => {
    expect(toBullConnection('redis://host').maxRetriesPerRequest).toBeNull();
  });
});

describe('bullPrefixOption', () => {
  it('adds nothing when no prefix is configured, so BullMQ keeps its own "bull" and a worker finds the jobs', () => {
    expect(bullPrefixOption(undefined)).toEqual({});
    expect(bullPrefixOption('')).toEqual({});
  });

  it('passes a configured prefix on', () => {
    expect(bullPrefixOption('staging')).toEqual({ prefix: 'staging' });
  });
});
