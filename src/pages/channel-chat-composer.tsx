import type { ChannelManagerAccountV4 } from "@cordisx/protocol/channel-manager/v3";
import { type KeyboardEvent, type Ref, useMemo, useState } from "cordisx/react";
import { Button, Icon, type MarkdownEditorHandle } from "cordisx/ui";
import { formatChannelSenderName, formatCopy, type MeshChannelMessageItem } from "../channel-chat-api.js";
import { resolveMessageComposer } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";
import { channelPlatformIcon } from "../platform-icons.js";

function rasterDataUrl(mediaType: string, data: string): string {
  return `data:${mediaType};base64,${data}`;
}

function truncateSnippet(text: string, maxLength = 72): string {
  const singleLine = text.replace(/\s+/gu, " ").trim();
  if (singleLine.length <= maxLength) return singleLine;
  return `${singleLine.slice(0, maxLength - 1)}…`;
}

function BotIdentityMiniAvatar({ account }: { readonly account: ChannelManagerAccountV4 }) {
  const [failed, setFailed] = useState(false);
  const avatar = account.accountAvatar;
  if (avatar && !failed) {
    return (
      <img
        className="cxc-chat-composer-avatar"
        src={rasterDataUrl(avatar.mediaType, avatar.data)}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  }
  const platformIcon = channelPlatformIcon(account.adapterKind);
  if (typeof platformIcon !== "string") {
    return (
      <img
        className="cxc-chat-composer-avatar"
        src={rasterDataUrl(platformIcon.image.mediaType, platformIcon.image.data)}
        alt=""
        draggable={false}
      />
    );
  }
  return <Icon name={platformIcon} className="cxc-chat-composer-avatar-icon" />;
}

export interface ChannelChatComposerProps {
  readonly locale: string;
  readonly account: ChannelManagerAccountV4;
  readonly botDisplayName: string;
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly onSubmit: () => void | Promise<void>;
  readonly sendEnabled: boolean;
  readonly sendDisabledReason?: CopyKey | undefined;
  readonly sending: boolean;
  readonly replyTo?: MeshChannelMessageItem | undefined;
  readonly onCancelReply: () => void;
  readonly editorRef?: Ref<MarkdownEditorHandle>;
  readonly fallbackTextareaRef?: Ref<HTMLTextAreaElement>;
}

export function ChannelChatComposer({
  locale,
  account,
  botDisplayName,
  value,
  onValueChange,
  onSubmit,
  sendEnabled,
  sendDisabledReason,
  sending,
  replyTo,
  onCancelReply,
  editorRef,
  fallbackTextareaRef,
}: ChannelChatComposerProps) {
  const HostMessageComposer = useMemo(() => resolveMessageComposer(), []);

  const placeholder = sendEnabled
    ? formatCopy(locale, "chat.composer.placeholder", { bot: botDisplayName })
    : copy(locale, sendDisabledReason ?? "chat.composer.disabled");
  const identityText = sendEnabled
    ? formatCopy(locale, "chat.composer.identity", { bot: botDisplayName })
    : copy(locale, sendDisabledReason ?? "chat.composer.disabled");
  const canSendNow = sendEnabled && !sending && value.trim().length > 0;

  const replyPill = replyTo
    ? (
      <div className="cxc-chat-reply-bar" data-channel-reply-bar="true">
        <span className="cxc-chat-reply-bar-text">
          <strong>
            {formatCopy(locale, "chat.reply.preview", {
              sender: formatChannelSenderName(replyTo, { locale, botDisplayName }).label,
            })}
          </strong>
          {": "}
          {truncateSnippet(replyTo.text || copy(locale, "message.non-text"))}
        </span>
        <button
          type="button"
          className="cxc-chat-reply-cancel"
          aria-label={copy(locale, "chat.reply.cancel")}
          title={copy(locale, "chat.reply.cancel")}
          onClick={onCancelReply}
        >
          <Icon name="host:close" className="cxc-chat-reply-cancel-icon" />
        </button>
      </div>
    )
    : undefined;

  const identityLeading = (
    <div className="cxc-chat-composer-identity" data-channel-bot-identity="true">
      <BotIdentityMiniAvatar account={account} />
      <span className="cxc-chat-composer-identity-text">{identityText}</span>
    </div>
  );

  if (HostMessageComposer) {
    return (
      <div className="cxc-chat-composer-wrap">
        <div
          className="cxc-chat-composer-column"
          data-channel-chat-composer="true"
          data-host-message-composer="true"
          data-disabled={!sendEnabled ? "true" : undefined}
        >
          <HostMessageComposer
            className="cxc-chat-host-composer"
            value={value}
            onValueChange={onValueChange}
            onSubmit={onSubmit}
            placeholder={placeholder}
            aria-label={formatCopy(locale, "chat.composer.placeholder", { bot: botDisplayName })}
            disabled={!sendEnabled}
            submitting={sending}
            submitDisabled={!canSendNow}
            submitShortcut="enter"
            submitLabel={copy(locale, "chat.composer.send")}
            topSlot={replyPill}
            leadingActions={identityLeading}
            {...(editorRef === undefined ? {} : { editorRef })}
          />
        </div>
      </div>
    );
  }

  const handleFallbackKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const native = event.nativeEvent as { isComposing?: boolean; keyCode?: number } | undefined;
    if (native?.isComposing || native?.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void onSubmit();
    }
  };

  return (
    <div className="cxc-chat-composer-wrap">
      <div className="cxc-chat-composer-column">
        <div
          className="cxc-chat-composer-card"
          data-channel-chat-composer="true"
          data-disabled={!sendEnabled ? "true" : undefined}
        >
          {replyPill ?? null}
          <textarea
            ref={fallbackTextareaRef}
            className="cxc-chat-composer-input"
            rows={2}
            value={value}
            disabled={!sendEnabled}
            placeholder={placeholder}
            aria-label={formatCopy(locale, "chat.composer.placeholder", { bot: botDisplayName })}
            data-channel-chat-input="true"
            onChange={event => {
              onValueChange(event.target.value);
              const target = event.target;
              target.style.height = "auto";
              target.style.height = `${Math.min(target.scrollHeight, 160)}px`;
            }}
            onKeyDown={handleFallbackKeyDown}
          />
          <div className="cxc-chat-composer-footer">
            {identityLeading}
            <Button
              variant="primary"
              className="cxc-chat-send-btn"
              disabled={!canSendNow}
              data-channel-chat-send="true"
              onClick={() => void onSubmit()}
            >
              {copy(locale, sending ? "chat.composer.sending" : "chat.composer.send")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
