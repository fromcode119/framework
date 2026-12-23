import React from 'react';
import NextLink from 'next/link';

/** Exactly what `next/link` accepts — `AdminLink` is a drop-in for it. */
export interface IAdminLinkProps extends React.ComponentProps<typeof NextLink> {
  /** The console mount the link leads to, when it may be another than the open page's (`AdminScopeHeaderConstants`). */
  mount?: string;
}
