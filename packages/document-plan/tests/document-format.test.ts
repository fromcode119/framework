import { describe, expect, it } from 'vitest';
import { DocumentFormat, IHeadData } from '../src';

const head = (over: Partial<IHeadData> = {}): IHeadData => ({
  title: 'Site', description: '', canonical: '', robots: '', siteName: '', siteUrl: '', ogTitle: '', ogDescription: '', ogImage: '', twitterCard: '', twitterHandle: '',
  markdownAlternate: true, markdownUserAgents: ['ClaudeBot', 'GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ChatGPT-User'],
  ...over,
});

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const CLAUDEBOT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)';
const GPTBOT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot';
const CHATGPT_USER = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';

describe('DocumentFormat', () => {
  it('gives a listed AI agent the page as Markdown whatever it accepts', () => {
    for (const agent of [CLAUDEBOT, GPTBOT, CHATGPT_USER]) expect(DocumentFormat.decide(head(), '*/*', agent)).toBe(true);
  });

  it('gives browsers and search engines the page', () => {
    expect(DocumentFormat.decide(head(), BROWSER_ACCEPT, BROWSER)).toBe(false);
    expect(DocumentFormat.decide(head(), BROWSER_ACCEPT, GOOGLEBOT)).toBe(false);
    expect(DocumentFormat.decide(head(), '', '')).toBe(false);
  });

  it('gives Markdown to any client that asks for it before HTML', () => {
    expect(DocumentFormat.decide(head(), 'text/markdown', 'curl/8.7.1')).toBe(true);
    expect(DocumentFormat.decide(head(), 'text/markdown, text/html;q=0.9', 'curl/8.7.1')).toBe(true);
    expect(DocumentFormat.decide(head(), 'text/html, text/markdown;q=0.5', 'curl/8.7.1')).toBe(false);
    expect(DocumentFormat.decide(head(), 'text/markdown;q=0', 'curl/8.7.1')).toBe(false);
  });

  it('gives everyone the page when the site does not offer Markdown', () => {
    expect(DocumentFormat.decide(head({ markdownAlternate: false }), 'text/markdown', CLAUDEBOT)).toBe(false);
    expect(DocumentFormat.decide(null, 'text/markdown', CLAUDEBOT)).toBe(false);
  });

  it('matches a token only as a whole word', () => {
    expect(DocumentFormat.listedAgent('Mozilla/5.0 (compatible; NotClaudeBotX/1.0)', ['ClaudeBot'])).toBe(false);
    expect(DocumentFormat.listedAgent('mozilla/5.0 (compatible; claudebot/1.0)', ['ClaudeBot'])).toBe(true);
    expect(DocumentFormat.listedAgent(CLAUDEBOT, ['', '  '])).toBe(false);
  });
});
