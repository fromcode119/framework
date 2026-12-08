/**
 * Who is told about registrations a server-render world cares about (`RenderRegistrationTrace`): what a
 * loading bundle PROVIDES, and what a render NEEDS, each as a kind and a key.
 */
export interface IRenderRegistrationObserver {
  provided(kind: string, key: string): void;
  needed(kind: string, key: string): void;
}
