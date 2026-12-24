import { Button } from '@/components/ui/view/button.client';
import { ChangeCard } from '@/components/ui/view/change-card.client';
import { ChatComposer } from '@/components/ui/view/chat-composer.client';
import { ChatFrame } from '@/components/ui/view/chat-frame.client';
import { ChatMessage } from '@/components/ui/view/chat-message.client';
import { ChatSuggestions } from '@/components/ui/view/chat-suggestions.client';
import { ChatText } from '@/components/ui/view/chat-text.client';
import { ChatThreadList } from '@/components/ui/view/chat-thread-list.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { PagePane } from '@/components/ui/view/page-pane.client';

/**
 * The kit's parts the assistant's screen is drawn from, handed to it through its slot.
 *
 * The assistant is a package of its own that the admin depends on, so it cannot import the kit back.
 */
export class ChatKitParts {
  static readonly ALL = { Button, ChangeCard, ChatComposer, ChatFrame, ChatMessage, ChatSuggestions, ChatText, ChatThreadList, ConfirmDialog, PagePane };
}
