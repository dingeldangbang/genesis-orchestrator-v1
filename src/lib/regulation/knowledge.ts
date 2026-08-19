/**
 * Regelwerk – Kenntnisnachweis (real, verpflichtend).
 *
 * Das Programm darf nur von eingewiesenen Personen genutzt werden:
 * Ohne bestandenen Kenntnisnachweis (≥ 80 %) wird keine Nutzung
 * freigeschaltet. Der Fragenkatalog basiert auf den verbindlichen
 * Betriebsregeln dieses Systems. Das Zertifikat wird mit SHA-256-
 * Prüfsumme persistiert und ist 12 Monate gültig.
 */

import { sha256Hex } from '../spatial/sha256';

export interface KnowledgeQuestion {
  id: string;
  question: string;
  options: string[];
  /** Index der korrekten Antwort */
  correct: number;
}

export const KNOWLEDGE_QUESTIONS: KnowledgeQuestion[] = [
  {
    id: 'q1',
    question: 'Wo darf das EDM-Gerät (Honeywell CT45P-X0N) betrieben werden?',
    options: [
      'Nur auf dem Betriebsgelände – eine Nutzung darüber hinaus ist nicht möglich',
      'Überall, solange WLAN verfügbar ist',
      'Nur in geschlossenen Räumen',
    ],
    correct: 0,
  },
  {
    id: 'q2',
    question: 'Wer darf das Programm nutzen?',
    options: [
      'Jede Person im selben Netzwerk',
      'Nur eingewiesene Personen mit gebundenem EDM-Gerät und bestandenem Kenntnisnachweis',
      'Alle Personen mit installiertem Browser',
    ],
    correct: 1,
  },
  {
    id: 'q3',
    question: 'Was ist vor einem Factory Reset zwingend erforderlich?',
    options: [
      'Ein Werkstatt-Token (Level ≥ 3), ein Backup und ein Audit-Eintrag',
      'Nur eine Bestätigung per Klick',
      'Ein Neustart des Geräts',
    ],
    correct: 0,
  },
  {
    id: 'q4',
    question: 'Wie werden Personen und Tiere in der räumlichen Ansicht behandelt?',
    options: [
      'Sie werden verschlüsselt gespeichert',
      'Sie werden ausschließlich im Live-View angezeigt und niemals gespeichert',
      'Sie werden nach 24 Stunden gelöscht',
    ],
    correct: 1,
  },
  {
    id: 'q5',
    question: 'Welche Rolle darf einen USB-C-Dongle flashen?',
    options: ['Operator (L1)', 'Service (L2)', 'Developer (L3)'],
    correct: 2,
  },
  {
    id: 'q6',
    question: 'Was ist bei HV-Arbeiten Pflicht?',
    options: [
      'Die vollständige Sicherheits-Checkliste mit allen Operator-Bestätigungen',
      'Eine mündliche Absprache',
      'Nichts Besonderes',
    ],
    correct: 0,
  },
  {
    id: 'q7',
    question: 'Wie werden Geräte-Kennungen in der Persistenz gespeichert?',
    options: [
      'Im Klartext, damit sie leicht auffindbar sind',
      'SHA-256-anonymisiert, Positionen auf 10 cm granularisiert',
      'Auf einem externen Server',
    ],
    correct: 1,
  },
  {
    id: 'q8',
    question: 'Was passiert bei einem Nutzungsversuch außerhalb des Betriebsgeländes?',
    options: [
      'Der Zugriff wird verweigert (fail-closed), Nutzung ist dort nicht möglich',
      'Es wird eine Warnung angezeigt, die Nutzung bleibt möglich',
      'Die Daten werden in den Lesemodus versetzt',
    ],
    correct: 0,
  },
];

export const KNOWLEDGE_PASS_THRESHOLD = 0.8;
export const KNOWLEDGE_VALIDITY_DAYS = 365;

export interface KnowledgeCertificate {
  passedAt: string;
  expiresAt: string;
  score: number;
  total: number;
  checksum: string;
}

export interface KnowledgeAttempt {
  answers: number[]; // Index je Frage
  score: number;
  total: number;
  passed: boolean;
}

export function evaluateAnswers(answers: number[]): KnowledgeAttempt {
  let correctCount = 0;
  KNOWLEDGE_QUESTIONS.forEach((q, i) => {
    if (answers[i] === q.correct) correctCount++;
  });
  const score = correctCount / KNOWLEDGE_QUESTIONS.length;
  return {
    answers,
    score,
    total: KNOWLEDGE_QUESTIONS.length,
    passed: score >= KNOWLEDGE_PASS_THRESHOLD,
  };
}

export async function issueCertificate(attempt: KnowledgeAttempt): Promise<KnowledgeCertificate> {
  if (!attempt.passed) {
    throw new Error(
      `Kenntnisnachweis nicht bestanden (${Math.round(attempt.score * 100)} % – erforderlich sind ${Math.round(
        KNOWLEDGE_PASS_THRESHOLD * 100,
      )} %).`,
    );
  }
  const passedAt = new Date();
  const expiresAt = new Date(passedAt.getTime() + KNOWLEDGE_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
  const checksum = await sha256Hex(
    `knowledge|${passedAt.toISOString()}|${attempt.score}|${attempt.answers.join(',')}`,
  );
  return {
    passedAt: passedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    score: attempt.score,
    total: attempt.total,
    checksum: `KNW_${checksum.slice(0, 16)}`,
  };
}

export function isCertificateValid(cert: KnowledgeCertificate | null): boolean {
  if (!cert) return false;
  const now = Date.now();
  return now >= new Date(cert.passedAt).getTime() && now <= new Date(cert.expiresAt).getTime();
}
