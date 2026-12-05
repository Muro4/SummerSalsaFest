import { describe, it, expect } from 'vitest';
import { isAttendeeName, isEmail, isOptionalEmail } from '../lib/validation';

describe('Attendee name validation', () => {
  it('accepts names in any alphabet, with accents, hyphens and apostrophes', () => {
    expect(isAttendeeName('John Doe')).toBe(true);
    expect(isAttendeeName('Jean-Luc Picard')).toBe(true);
    expect(isAttendeeName('José María')).toBe(true);
    expect(isAttendeeName("O'Brien")).toBe(true);
    expect(isAttendeeName('Иван Георгиев')).toBe(true);
  });

  it('rejects numbers, symbols and over-long names', () => {
    expect(isAttendeeName('John Doe 123')).toBe(false);
    expect(isAttendeeName('Jane@Doe')).toBe(false);
    expect(isAttendeeName('A'.repeat(151))).toBe(false);
  });

  it('rejects empty, blank and one-letter names', () => {
    expect(isAttendeeName('')).toBe(false);
    expect(isAttendeeName('   ')).toBe(false);
    expect(isAttendeeName('A')).toBe(false);
    expect(isAttendeeName(null)).toBe(false);
  });
});

describe('Email validation', () => {
  it('requires a well-formed address for isEmail', () => {
    expect(isEmail('dancer@example.com')).toBe(true);
    expect(isEmail('')).toBe(false);
    expect(isEmail('not-an-email')).toBe(false);
  });

  it('allows an empty value for isOptionalEmail', () => {
    expect(isOptionalEmail(undefined)).toBe(true);
    expect(isOptionalEmail('')).toBe(true);
    expect(isOptionalEmail('bad@')).toBe(false);
  });
});
