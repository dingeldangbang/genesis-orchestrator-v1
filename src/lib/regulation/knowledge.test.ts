import { describe, expect, it } from 'vitest';
import {
  KNOWLEDGE_PASS_THRESHOLD,
  KNOWLEDGE_QUESTIONS,
  KNOWLEDGE_VALIDITY_DAYS,
  evaluateAnswers,
  isCertificateValid,
  issueCertificate,
} from './knowledge';

function answersWith(correctCount: number): number[] {
  return KNOWLEDGE_QUESTIONS.map((q, i) => (i < correctCount ? q.correct : (q.correct + 1) % q.options.length));
}

describe('Regelwerk – Kenntnisnachweis', () => {
  it('Fragenkatalog: 8 Fragen mit je 3 Optionen und gültiger Lösung', () => {
    expect(KNOWLEDGE_QUESTIONS).toHaveLength(8);
    for (const q of KNOWLEDGE_QUESTIONS) {
      expect(q.id).toBeTruthy();
      expect(q.question.length).toBeGreaterThan(10);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.correct).toBeGreaterThanOrEqual(0);
      expect(q.correct).toBeLessThan(q.options.length);
    }
  });

  it('Bestehensgrenze liegt bei 80 %', () => {
    expect(KNOWLEDGE_PASS_THRESHOLD).toBe(0.8);
  });

  it('evaluateAnswers: alle richtig → 100 %, bestanden', () => {
    const attempt = evaluateAnswers(KNOWLEDGE_QUESTIONS.map((q) => q.correct));
    expect(attempt.score).toBe(1);
    expect(attempt.total).toBe(8);
    expect(attempt.passed).toBe(true);
  });

  it('evaluateAnswers: 6/8 = 75 % → nicht bestanden', () => {
    const attempt = evaluateAnswers(answersWith(6));
    expect(attempt.score).toBeCloseTo(0.75, 6);
    expect(attempt.passed).toBe(false);
  });

  it('evaluateAnswers: 7/8 = 87,5 % → bestanden (Grenze ≥ 80 %)', () => {
    const attempt = evaluateAnswers(answersWith(7));
    expect(attempt.score).toBeCloseTo(0.875, 6);
    expect(attempt.passed).toBe(true);
  });

  it('issueCertificate verweigert nicht bestandene Versuche', async () => {
    await expect(issueCertificate(evaluateAnswers(answersWith(5)))).rejects.toThrowError(
      /nicht bestanden \(63 % – erforderlich sind 80 %\)/,
    );
  });

  it('issueCertificate: Zertifikat mit KNW_-Prüfsumme und 365 Tagen Gültigkeit', async () => {
    const cert = await issueCertificate(evaluateAnswers(KNOWLEDGE_QUESTIONS.map((q) => q.correct)));
    expect(cert.checksum).toMatch(/^KNW_[0-9a-f]{16}$/);
    expect(cert.total).toBe(8);
    const validityDays =
      (new Date(cert.expiresAt).getTime() - new Date(cert.passedAt).getTime()) / (24 * 60 * 60 * 1000);
    expect(validityDays).toBeCloseTo(KNOWLEDGE_VALIDITY_DAYS, 1);
    expect(KNOWLEDGE_VALIDITY_DAYS).toBe(365);
    expect(isCertificateValid(cert)).toBe(true);
  });

  it('isCertificateValid: null, abgelaufen und vordatiert sind ungültig', () => {
    expect(isCertificateValid(null)).toBe(false);

    const now = Date.now();
    const expired = {
      passedAt: new Date(now - 400 * 24 * 3600 * 1000).toISOString(),
      expiresAt: new Date(now - 35 * 24 * 3600 * 1000).toISOString(),
      score: 1,
      total: 8,
      checksum: 'KNW_deadbeefdeadbeef',
    };
    expect(isCertificateValid(expired)).toBe(false);

    const future = {
      passedAt: new Date(now + 24 * 3600 * 1000).toISOString(),
      expiresAt: new Date(now + 366 * 24 * 3600 * 1000).toISOString(),
      score: 1,
      total: 8,
      checksum: 'KNW_deadbeefdeadbeef',
    };
    expect(isCertificateValid(future)).toBe(false);
  });

  it('Zwei Zertifikate desselben Versuchs unterscheiden sich im Zeitstempel-Hash', async () => {
    const attempt = evaluateAnswers(answersWith(8));
    const a = await issueCertificate(attempt);
    await new Promise((r) => setTimeout(r, 5));
    const b = await issueCertificate(attempt);
    expect(a.checksum).not.toStrictEqual(b.checksum);
  });
});
