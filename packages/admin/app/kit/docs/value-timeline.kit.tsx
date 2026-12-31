import { KitCopy } from '@/app/kit/kit-copy';
import { ValueTimeline } from '@/components/ui/view/value-timeline.client';
import { Badge } from '@/components/ui/view/badge.client';
import { Button } from '@/components/ui/view/button.client';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';
import { IValueTimelineStep } from '@/components/ui/interfaces/value-timeline-step.interface';
import { KitDoc } from '@/app/kit/kit-doc';

/** ValueTimeline: a value that changes on dates, with the one in force always the large one. */
export class ValueTimelineKit {
  private static t(key: string): string {
    return KitCopy.t(`docs.value-timeline.${key}`);
  }

  private static steps(now: number): IValueTimelineStep[] {
    const all = [['30', 'until'], ['60', 'january'], ['45', 'february'], ['60', 'later']];
    return all.map(([value, when], index) => ({
      key: String(index), value, when: ValueTimelineKit.t(when), state: index < now ? ValueTimelineState.PAST : index === now ? ValueTimelineState.NOW : ValueTimelineState.NEXT,
      accent: index === 2, tag: index === 2 ? ValueTimelineKit.t('special') : undefined, onOpen: index < now ? undefined : () => undefined,
    }));
  }

  private static action(): any {
    return <Button variant={ButtonVariant.OUTLINE}>{ValueTimelineKit.t('change')}</Button>;
  }

  static doc(): KitDoc {
    const t = ValueTimelineKit.t;
    const mark = (variant: BadgeVariant) => <Badge variant={variant}>{t('inForce')}</Badge>;
    return {
      slug: 'value-timeline', name: 'ValueTimeline', group: KitCopy.t('docs.small.data'),
      intro: t('intro'),
      from: "import { ValueTimeline } from '@fromcode119/sdk/admin';",
      examples: [
        { title: t('usual'), text: t('usualText'), demo: <div className="w-full"><ValueTimeline label={t('label')} current="30" mark={mark(BadgeVariant.GRAY)} note={t('next')} action={ValueTimelineKit.action()} steps={ValueTimelineKit.steps(0)} /></div>, code: '<ValueTimeline label="Value over time" current="30" mark={<Badge>In force</Badge>}\n  note="60 from 1 January" action={<Button>New value</Button>}\n  steps={[{ key: \'1\', value: \'30\', when: \'until 31 December\', state: \'now\', onOpen }, …]} />' },
        { title: t('other'), text: t('otherText'), demo: <div className="w-full"><ValueTimeline label={t('label')} current="45" instead="60" mark={mark(BadgeVariant.SUCCESS)} note={t('after')} steps={ValueTimelineKit.steps(2)} /></div>, code: '<ValueTimeline current="45" instead="60" … />\nsteps={[…, { key: \'3\', value: \'45\', when, state: \'now\', accent: true, tag: \'Special\' }]}' },
        { title: t('single'), text: t('singleText'), demo: <div className="w-full"><ValueTimeline label={t('label')} current="30" steps={[]} action={ValueTimelineKit.action()} /></div>, code: '<ValueTimeline current="30" steps={[]} … />' },
      ],
      options: [
        { name: 'current', type: 'ReactNode', does: t('optCurrent') },
        { name: 'instead', type: 'ReactNode', does: t('optInstead') },
        { name: 'mark', type: 'ReactNode', does: t('optMark') },
        { name: 'note', type: 'ReactNode', does: t('optNote') },
        { name: 'action', type: 'ReactNode', does: t('optAction') },
        { name: 'steps', type: 'IValueTimelineStep[]', does: t('optSteps') },
        { name: 'steps[].state', type: 'ValueTimelineState', does: t('optState') },
        { name: 'label', type: 'string', does: t('optLabel') },
      ],
    };
  }
}
