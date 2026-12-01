import type { ReactNode } from 'react';
import { Reactor } from '@fromcode119/react-class-components';
import { CirclesPageClient } from '@/app/sites/circles/page.client';

/** Circles of sites — platform admins only. */
export class CirclesPage extends Reactor {
  render(): ReactNode {
    return <CirclesPageClient />;
  }
}
