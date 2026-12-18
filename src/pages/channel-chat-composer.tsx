import {
  type ChangeEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type Ref,
  useMemo,
  useRef,
  useState,
} from "cordisx/react";

type ComposerPasteEvent = Parameters<NonNullable<HTMLAttributes<HTMLDivElement>["onPaste"]>>[0];
type ComposerDragEvent = Parameters<NonNullable<HTMLAttributes<HTMLDivElement>["onDragOver"]>>[0];
import { Button, Icon, type MarkdownEditorHandle } from "cordisx/ui";
import { formatChannelSenderName, formatCopy, type MeshChannelMessageItem } from "../channel-chat-api.js";
import {
  type ChannelPendingAttachment,
  extractClipboardFiles,
  formatAttachmentSize,
  isImageMimeType,
  MAX_CHANNEL_ATTACHMENT_BYTES,
  MAX_CHANNEL_ATTACHMENTS,
} from "../channel-chat-features.js";
import { resolveMessageComposer } from "../host-workspace.js";
import { copy, type CopyKey } from "../locales.js";

function truncateSnippet(text: string, maxLength = 72): string {
  const singleLine = text.replace(/\s+/gu, " ").trim();
  if (singleLine.length <= maxLength) return singleLine;
  return `${singleLine.slice(0, maxLength - 1)}…`;
}

/** Crisp 16x16 Lucide Paperclip glyph aligned to CordisX 1.75 stroke weight. */
function PaperclipIcon({ className = "cxc-chat-attach-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-action-glyph="paperclip"
      aria-hidden="true"
    >
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  );
}

/** Crisp 14x14 Lucide File glyph for non-image attachment chips. */
function FileChipIcon({ className = "cxc-chat-attachment-file-icon" }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
    </svg>
  );
}

export interface ChannelChatComposerProps {
  readonly locale: string;
  readonly botDisplayName: string;
  readonly value: string;
  readonly onValueChange: (next: string) => void;
  readonly onSubmit: () => void | Promise<void>;
  readonly sendEnabled: boolean;
  readonly sendDisabledReason?: CopyKey | undefined;
  readonly sending: boolean;
  readonly mediaUploadSupported?: boolean;
  readonly attachments?: readonly ChannelPendingAttachment[];
  readonly onAddAttachments?: ((items: readonly ChannelPendingAttachment[]) => void) | undefined;
  readonly onRemoveAttachment?: ((id: string) => void) | undefined;
  readonly onAttachmentError?: ((message: string) => void) | undefined;
  readonly replyTo?: MeshChannelMessageItem | undefined;
  readonly onCancelReply: () => void;
  readonly editorRef?: Ref<MarkdownEditorHandle>;
  readonly fallbackTextareaRef?: Ref<HTMLTextAreaElement>;
}

let attachmentSeq = 0;

function nextAttachmentId(): string {
  attachmentSeq += 1;
  return `att-${attachmentSeq}-${Date.now()}`;
}

function createPreviewUrl(file: File): string | undefined {
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    try {
      return URL.createObjectURL(file);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function ChannelChatComposer({
  locale,
  botDisplayName,
  value,
  onValueChange,
  onSubmit,
  sendEnabled,
  sendDisabledReason,
  sending,
  mediaUploadSupported = false,
  attachments = [],
  onAddAttachments,
  onRemoveAttachment,
  onAttachmentError,
  replyTo,
  onCancelReply,
  editorRef,
  fallbackTextareaRef,
}: ChannelChatComposerProps) {
  const HostMessageComposer = useMemo(() => resolveMessageComposer(), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  const placeholder = sendEnabled
    ? formatCopy(locale, "chat.composer.placeholder", { bot: botDisplayName })
    : copy(locale, sendDisabledReason ?? "chat.composer.disabled");
  const canSendNow = sendEnabled && !sending && (value.trim().length > 0 || attachments.length > 0);
  const canAttach = sendEnabled && !sending && mediaUploadSupported && onAddAttachments !== undefined;
  const attachLabel = copy(locale, "chat.attach.add");
  const attachTooltip = !mediaUploadSupported
    ? copy(locale, "chat.attach.unsupported")
    : attachLabel;

  const ingestFiles = (files: readonly File[]) => {
    if (files.length === 0) return;
    if (!sendEnabled || sending) return;
    if (!mediaUploadSupported || !onAddAttachments) {
      onAttachmentError?.(copy(locale, "chat.attach.unsupported"));
      return;
    }

    const remainingSlots = MAX_CHANNEL_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      onAttachmentError?.(formatCopy(locale, "chat.attach.too-many", { max: MAX_CHANNEL_ATTACHMENTS }));
      return;
    }

    const accepted: ChannelPendingAttachment[] = [];
    let exceededCount = false;

    for (const file of files) {
      const name = file.name?.trim() || (isImageMimeType(file.type || "") ? "image.png" : "attachment");
      if (file.size > MAX_CHANNEL_ATTACHMENT_BYTES) {
        onAttachmentError?.(formatCopy(locale, "chat.attach.too-large", { name }));
        continue;
      }
      if (accepted.length >= remainingSlots) {
        exceededCount = true;
        continue;
      }
      const mimeType = file.type || "application/octet-stream";
      const kind: "image" | "file" = isImageMimeType(mimeType, name) ? "image" : "file";
      const previewUrl = kind === "image" ? createPreviewUrl(file) : undefined;
      accepted.push({
        id: nextAttachmentId(),
        name,
        mimeType,
        size: file.size,
        kind,
        file,
        ...(previewUrl === undefined ? {} : { previewUrl }),
      });
    }

    if (exceededCount) {
      onAttachmentError?.(formatCopy(locale, "chat.attach.too-many", { max: MAX_CHANNEL_ATTACHMENTS }));
    }
    if (accepted.length > 0) {
      onAddAttachments(accepted);
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (fileList && fileList.length > 0) {
      ingestFiles(Array.from(fileList));
    }
    event.target.value = "";
  };

  const handlePaste = (event: ComposerPasteEvent) => {
    const files = extractClipboardFiles(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    ingestFiles(files);
  };

  const handleDragEnter = (event: ComposerDragEvent) => {
    if (!sendEnabled || sending) return;
    const types = event.dataTransfer?.types;
    const hasFiles = types ? Array.from(types).includes("Files") : true;
    if (!hasFiles) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (event: ComposerDragEvent) => {
    if (!sendEnabled || sending) return;
    const types = event.dataTransfer?.types;
    const hasFiles = types ? Array.from(types).includes("Files") : true;
    if (!hasFiles) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: ComposerDragEvent) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDrop = (event: ComposerDragEvent) => {
    dragDepthRef.current = 0;
    setDragActive(false);
    const fileList = event.dataTransfer?.files;
    if (!fileList || fileList.length === 0) return;
    event.preventDefault();
    ingestFiles(Array.from(fileList));
  };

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

  const attachmentsStrip = attachments.length > 0
    ? (
      <div className="cxc-chat-attachments-strip" data-channel-attachments="true">
        {attachments.map(att => (
          <div
            key={att.id}
            className="cxc-chat-attachment-chip"
            data-attachment-kind={att.kind}
            data-channel-attachment-chip={att.id}
          >
            {att.kind === "image" && att.previewUrl
              ? (
                <img
                  className="cxc-chat-attachment-thumb"
                  src={att.previewUrl}
                  alt={att.name}
                  draggable={false}
                />
              )
              : <FileChipIcon className="cxc-chat-attachment-file-icon" />}
            <span className="cxc-chat-attachment-meta">
              <span className="cxc-chat-attachment-name" title={att.name}>{att.name}</span>
              <span className="cxc-chat-attachment-size">{formatAttachmentSize(att.size)}</span>
            </span>
            {onRemoveAttachment
              ? (
                <button
                  type="button"
                  className="cxc-chat-attachment-remove"
                  aria-label={`${copy(locale, "chat.attach.remove")}: ${att.name}`}
                  title={copy(locale, "chat.attach.remove")}
                  data-channel-remove-attachment={att.id}
                  onClick={() => onRemoveAttachment(att.id)}
                >
                  <Icon name="host:close" className="cxc-chat-reply-cancel-icon" />
                </button>
              )
              : null}
          </div>
        ))}
      </div>
    )
    : undefined;

  const topSlot = replyPill || attachmentsStrip
    ? (
      <div className="cxc-chat-composer-top-slot">
        {replyPill}
        {attachmentsStrip}
      </div>
    )
    : undefined;

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      className="cxc-chat-file-input"
      tabIndex={-1}
      aria-hidden="true"
      data-channel-file-input="true"
      onChange={handleFileInputChange}
    />
  );

  const attachLeadingAction = (
    <button
      type="button"
      className="cxc-chat-attach-btn"
      aria-label={attachLabel}
      title={attachTooltip}
      disabled={!canAttach}
      data-channel-attach-btn="true"
      data-upload-supported={mediaUploadSupported ? "true" : "false"}
      onClick={() => {
        if (canAttach) fileInputRef.current?.click();
      }}
    >
      <PaperclipIcon className="cxc-chat-attach-icon" />
    </button>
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
          {hiddenFileInput}
          <HostMessageComposer
            className="cxc-chat-host-composer"
            layout="auto"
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
            dragActive={dragActive}
            topSlot={topSlot}
            leadingActions={attachLeadingAction}
            onPaste={handlePaste}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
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
        {hiddenFileInput}
        <div
          className="cxc-chat-composer-card"
          data-channel-chat-composer="true"
          data-disabled={!sendEnabled ? "true" : undefined}
          data-drag-active={dragActive ? "true" : undefined}
          onPaste={handlePaste}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {topSlot ?? null}
          <textarea
            ref={fallbackTextareaRef}
            className="cxc-chat-composer-input"
            rows={1}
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
            {attachLeadingAction}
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
