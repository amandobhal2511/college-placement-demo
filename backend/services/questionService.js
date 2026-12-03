import { randomUUID } from 'node:crypto';
import { fail, object, string, uuid } from '../utils/validation.js';

export function validateQuestions(input, existing = []) {
  if (!Array.isArray(input) || input.length > 20) fail('Provide at most 20 application questions.');
  const seen = new Set();
  return input.map(item => {
    object(item);
    const id = item.id ? uuid(item.id, 'Question ID') : randomUUID();
    if (item.id && !existing.some(q => q.id === id)) fail('Unknown question ID. Omit the ID when adding a new question.');
    if (seen.has(id)) fail('Question IDs must be unique.');
    seen.add(id);
    if (!['short_text', 'long_text'].includes(item.type)) fail('Questions must use short_text or long_text.');
    if (typeof item.required !== 'boolean') fail('Each question must specify whether it is required.');
    return { id, label: string(item.label, 'Question label', 300, true), type: item.type, required: item.required };
  });
}
export function validateAnswers(input, questions) {
  let answers;
  try { answers = input === undefined ? {} : typeof input === 'string' ? JSON.parse(input) : input; } catch { fail('Answers must be a valid JSON object.'); }
  object(answers);
  const ids = new Set(questions.map(q => q.id));
  for (const key of Object.keys(answers)) if (!ids.has(key)) fail('The application form changed or contains an unknown question. Reload the form and try again.');
  return questions.map(question => ({ ...question, answer: string(answers[question.id], question.label, question.type === 'short_text' ? 500 : 5000, question.required) }));
}
