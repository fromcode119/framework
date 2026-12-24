// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { AiText } from '@ai/i18n/ai-text';
import { ChatWords } from '@ai/chat/chat-words';

/** The assistant speaks the console's language — read from `<html lang>`, which the console sets. */
describe('the assistant in the console language', () => {
  afterEach(() => { document.documentElement.lang = ''; });

  it('follows the console', () => {
    document.documentElement.lang = 'bg';
    expect(AiText.t('ai.greeting')).toBe('С какво да помогна?');
    document.documentElement.lang = 'en';
    expect(AiText.t('ai.greeting')).toBe('How can I help?');
  });

  it('reads a value out the way a person would, and shows tags only when they are the difference', () => {
    document.documentElement.lang = 'bg';
    expect(ChatWords.value(true)).toBe('Да');
    expect(ChatWords.value('<p>Пон–Пет</p><p>10–18</p>')).toBe('Пон–Пет\n10–18');
    expect(ChatWords.differOnlyInTags('<p>Едно</p>', '<h2>Едно</h2>')).toBe(true);
    expect(ChatWords.differOnlyInTags('Едно', 'Две')).toBe(false);
  });
});
