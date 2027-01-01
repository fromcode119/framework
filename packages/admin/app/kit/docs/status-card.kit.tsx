import { FrameworkIcons } from '@fromcode119/react';
import { KitCopy } from '@/app/kit/kit-copy';
import { KitDoc } from '@/app/kit/kit-doc';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ValueTimelineState } from '@/components/ui/enums/value-timeline-state.enum';
import { StatusCard } from '@/components/ui/view/status-card.client';
import { StatusTone } from '@/components/ui/enums/status-tone.enum';

export class StatusCardKit {
  static doc(): KitDoc {
    const t = (key: string): string => KitCopy.t(`docs.status-card.${key}`);
    const steps = [
      { key: 'download', label: t('download'), state: ValueTimelineState.PAST },
      { key: 'install', label: t('install'), state: ValueTimelineState.NOW },
      { key: 'check', label: t('check'), state: ValueTimelineState.NEXT },
    ];
    return {
      slug: 'status-card', name: 'StatusCard', group: KitCopy.t('docs.alert.feedback'),
      intro: t('intro'),
      from: "import { StatusCard } from '@fromcode119/sdk/admin';",
      examples: [
        {
          title: t('allRight'),
          demo: <div className="fc-kitdoc__cell--wide"><StatusCard tone={StatusTone.SUCCESS} icon={<FrameworkIcons.Check size={20} />} title={t('upToDate')}>{t('upToDateLine')}</StatusCard></div>,
          code: '<StatusCard tone={StatusTone.SUCCESS} icon={<FrameworkIcons.Check size={20} />} title="Everything is up to date">Version 2.4, checked today at 09:55</StatusCard>',
        },
        {
          title: t('withAction'), text: t('withActionText'),
          demo: <div className="fc-kitdoc__cell--wide"><StatusCard tone={StatusTone.INFO} icon={<FrameworkIcons.ArrowUp size={20} />} title={t('newVersion')} action={<Button variant={ButtonVariant.PRIMARY}>{t('install')}</Button>}>{t('newVersionLine')}</StatusCard></div>,
          code: '<StatusCard tone={StatusTone.INFO} icon={<FrameworkIcons.ArrowUp size={20} />} title="New version 2.5"\n  action={<Button variant={ButtonVariant.PRIMARY}>Install</Button>}>\n  Now running 2.4\n</StatusCard>',
        },
        {
          title: t('withSteps'), text: t('withStepsText'),
          demo: <div className="fc-kitdoc__cell--wide"><StatusCard tone={StatusTone.INFO} icon={<FrameworkIcons.Loader size={20} />} title={t('installing')} steps={steps} stepsLabel={t('installing')}>{t('installingLine')}</StatusCard></div>,
          code: "<StatusCard tone={StatusTone.INFO} icon={<FrameworkIcons.Loader size={20} />} title=\"Installing 2.5\" stepsLabel=\"Installing 2.5\"\n  steps={[\n    { key: 'download', label: 'Download', state: ValueTimelineState.PAST },\n    { key: 'install', label: 'Install', state: ValueTimelineState.NOW },\n    { key: 'check', label: 'Check', state: ValueTimelineState.NEXT },\n  ]} />",
        },
      ],
      options: [
        { name: 'tone', type: 'StatusTone.SUCCESS · INFO · WARNING · DANGER', does: t('toneDoes') },
        { name: 'icon', type: 'ReactNode', does: t('iconDoes') },
        { name: 'title', type: 'ReactNode', does: t('titleDoes') },
        { name: 'children', type: 'ReactNode', does: t('childrenDoes') },
        { name: 'action', type: 'ReactNode', does: t('actionDoes') },
        { name: 'steps', type: 'IStatusCardStep[]', does: t('stepsDoes') },
        { name: 'stepsLabel', type: 'string', does: t('stepsLabelDoes') },
        { name: 'body', type: 'ReactNode', does: t('bodyDoes') },
      ],
    };
  }
}
