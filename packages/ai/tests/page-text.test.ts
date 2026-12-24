// @vitest-environment jsdom
import { PageText } from '@ai/chat/site/page-text';
import { ValueDifference } from '@ai/chat/site/value-difference';
import { ValuePairs } from '@ai/chat/site/value-pairs';

const page = (body: string) => new DOMParser().parseFromString(`<body>${body}</body>`, 'text/html');

describe('a change shown on the page it is about', () => {
  it('finds the text wherever the page says it, and goes back and forth', () => {
    const site = page('<div><p>Поръчай   до <b>26 декември</b></p></div><footer><span>Поръчай до 26 декември!</span></footer>');
    const text = new PageText(site, [{ number: 1, field: 'a', pairs: ValuePairs.of('Поръчай до 26 декември', 'Поръчай до 31 декември') }]);
    expect(text.places.get(1)?.map((element) => element.tagName)).toEqual(['P', 'SPAN']);
    text.show(true);
    expect(site.body.textContent).toContain('Поръчай до 31 декември!');
    expect(site.querySelector('p')?.textContent).toBe('Поръчай до 31 декември');
    text.show(false);
    expect(site.querySelector('b')?.textContent).toBe('26 декември');
  });

  it('knows a price by its number, written the way the page writes it, and leaves a year alone', () => {
    const site = page('<strong>49,90 €</strong><p>От 49,90 нататък цената за всички модели е друга</p>');
    const text = new PageText(site, [{ number: 1, field: 'a', pairs: ValuePairs.of(49.9, 45) }]);
    text.show(true);
    expect(text.places.get(1)).toHaveLength(1);
    expect(site.querySelector('strong')?.textContent).toBe('45,00 €');
  });

  it('gives one place one number, and tells fields that say the same apart by their order', () => {
    const site = page('<p>Коледно предложение до 26 декември</p><b>до 26 декември</b><i>до 26 декември</i>');
    const text = new PageText(site, [
      { number: 1, field: 'a', pairs: ValuePairs.of('до 26 декември', 'до 31 декември') },
      { number: 2, field: 'b', pairs: ValuePairs.of('Коледно предложение до 26 декември', 'Новогодишно предложение') },
      { number: 3, field: 'c', pairs: ValuePairs.of('до 26 декември', 'до 2 януари') },
    ]);
    text.show(true);
    expect([1, 2, 3].map((number) => text.places.get(number)?.map((element) => element.textContent))).toEqual([['до 31 декември'], ['Новогодишно предложение'], ['до 2 януари']]);
  });

  it('says nothing about a value the page does not show', () => {
    expect(new PageText(page('<p>Начало</p>'), [{ number: 1, field: 'a', pairs: ValuePairs.of('Контакти', 'Връзка') }]).places.size).toBe(0);
  });

  it('takes only the pieces of a page that differ', () => {
    const blocks = [{ type: 'hero', data: { title: 'Едно', text: '<p>Две</p><p>Три</p>' } }];
    const next = [{ type: 'hero', data: { title: 'Едно', text: '<p>Две</p><p>Четири</p>' } }];
    expect(ValuePairs.of(blocks, next)).toEqual([{ before: 'Три', after: 'Четири' }]);
  });
});

describe('what becomes different, in as few words as say it', () => {
  const pair = (before: string, after: string) => ({ before, after });

  it('is one headline when every place changes the same thing', () => {
    expect(ValueDifference.shared([pair('Само до 26 декември вечерта', 'Само до 31 декември вечерта'), pair('Важи до 26 декември.', 'Важи до 31 декември.')]))
      .toEqual(pair('26 декември', '31 декември'));
  });

  it('is no headline when the places differ, or when it is a whole sentence', () => {
    expect(ValueDifference.shared([pair('Едно', 'Две'), pair('Едно', 'Три')])).toBeNull();
    expect(ValueDifference.shared([pair('Табло за всички мечти на годината', 'Подарък, който се помни дълго време')])).toBeNull();
  });
});
