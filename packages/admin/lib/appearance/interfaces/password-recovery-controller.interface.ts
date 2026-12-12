import { FormEvent } from 'react';

/**
 * Everything an appearance needs to draw the forgot-password and reset-password screens in its own
 * design, and nothing more. `submit` is the framework page's own request; the appearance renders the
 * values, the setters and the outcome. One frame serves both screens: `isReset` says which one.
 */
export interface IPasswordRecoveryController {
  /** False on the "send me a link" screen, true on the "choose a new password" screen. */
  isReset: boolean;

  email: string;
  setEmail: (value: string) => void;

  /** The code from the emailed link; filled from the address when the link was followed. */
  resetCode: string;
  setResetCode: (value: string) => void;
  newPassword: string;
  setNewPassword: (value: string) => void;
  confirmPassword: string;
  setConfirmPassword: (value: string) => void;

  /** Sends the request for the current screen. Safe to wire straight to a `<form onSubmit>`. */
  submit: (event?: FormEvent) => void;
  backToLogin: () => void;
  /** From the reset screen: ask for a fresh link. */
  requestNewLink: () => void;

  isLoading: boolean;
  /** The failure to show, already worded for a person. Empty when there is none. */
  error: string;
  /** The success to show, already worded for a person. Empty until the request succeeded. */
  message: string;

  /** The workspace this domain serves, from the PUBLIC host route. Empty on the shared admin host. */
  workspace: string;
  /** The words the framework would have used, for a design that wants them rather than its own. */
  title: string;
  subtitle: string;
}
