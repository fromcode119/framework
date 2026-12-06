import React from 'react';
import { useRouter } from 'next/navigation';

export interface IAuthProviderViewProps {
  children: React.ReactNode;
  router: ReturnType<typeof useRouter>;
}
