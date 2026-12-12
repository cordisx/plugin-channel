import { useId, useState } from "cordisx/react";
import { Icon, StatusBadge } from "cordisx/ui";
import { copy, type CopyKey } from "./locales.js";
import styles from "./channel.css?inline";
import type { ChannelDeliveryStatus, ChannelToolRenderData, ChannelToolTargetItem } from "./channel-tool-matcher.js";
import type { ToolRendererProps } from "./conversations-tool-renderers.js";

declare const __CORDISX_GRAPH_STYLES__: boolean | undefined;

const MAX_COLLAPSED_BATCH_TARGETS = 4;
const OPAQUE_CHANNEL_ID_RE = /^(?:oc|ou|om|on|cli)_[a-z0-9]{8,}$/i;

// Official Feishu/Lark open-platform vector brand mark (transparent viewBox 0 0 16 16).
const FEISHU_LOGO_PATHS = [
  {
    fill: "#00D6B9",
    d: "M8.5611 8.26287L8.59322 8.23075C8.6141 8.20988 8.63658 8.18739 8.65906 8.16652L8.70402 8.12316L8.8373 7.99148L9.02037 7.81324L9.17613 7.65908L9.32226 7.51456L9.47481 7.36361L9.61452 7.22551L9.81043 7.03281C9.84737 6.99588 9.8859 6.96055 9.92444 6.92522C9.9951 6.86099 10.069 6.79836 10.1428 6.73734C10.2119 6.68274 10.2825 6.62975 10.3548 6.57836C10.456 6.5061 10.5603 6.44026 10.6663 6.37603C10.7707 6.31501 10.8783 6.2572 10.9875 6.2026C11.0903 6.15282 11.1963 6.10625 11.3038 6.0645C11.3633 6.04041 11.4243 6.01954 11.4853 5.99866C11.5158 5.98903 11.5463 5.97779 11.5784 5.96815C11.3071 4.90028 10.8109 3.90468 10.122 3.04556C9.98868 2.88016 9.78634 2.78381 9.57438 2.78381H3.94598C3.88817 2.78381 3.84 2.83038 3.84 2.8898C3.84 2.92352 3.85605 2.95403 3.88335 2.97491C5.80391 4.38321 7.39689 6.19297 8.54826 8.27732L8.5611 8.26287Z",
  },
  {
    fill: "#3370FF",
    d: "M6.32424 13.2168C9.23077 13.2168 11.7631 11.6126 13.0831 9.24238C13.1297 9.15887 13.1747 9.07537 13.218 8.99026C13.1522 9.11712 13.0783 9.23917 12.9964 9.35478C12.9675 9.39493 12.9386 9.43508 12.9081 9.47522C12.8696 9.525 12.831 9.57157 12.7909 9.61814C12.7588 9.65507 12.7266 9.6904 12.6929 9.72573C12.6255 9.79638 12.5548 9.86383 12.4809 9.92646C12.4392 9.96178 12.3991 9.99551 12.3557 10.0276C12.3059 10.0662 12.2545 10.1031 12.2031 10.1368C12.171 10.1593 12.1373 10.1802 12.1036 10.2011C12.0699 10.2219 12.0345 10.2428 11.9976 10.2637C11.9253 10.3038 11.8499 10.3424 11.7744 10.3761C11.7085 10.405 11.6411 10.4323 11.5737 10.458C11.4998 10.4853 11.4259 10.5094 11.3488 10.5302C11.2348 10.5624 11.1208 10.5864 11.0036 10.6041C10.9201 10.617 10.8334 10.6266 10.7483 10.633C10.6583 10.6394 10.5668 10.641 10.4753 10.641C10.3741 10.6394 10.2729 10.633 10.1702 10.6218C10.0947 10.6137 10.0192 10.6025 9.94375 10.5897C9.87791 10.5784 9.81208 10.564 9.74624 10.5479C9.71091 10.5399 9.67719 10.5302 9.64186 10.5206C9.54551 10.4949 9.44916 10.4676 9.35281 10.4403C9.30464 10.4259 9.25646 10.413 9.20989 10.3986C9.13763 10.3777 9.06698 10.3552 8.99632 10.3327C8.93851 10.3151 8.8807 10.2958 8.82289 10.2765C8.76829 10.2589 8.71209 10.2412 8.65749 10.2219L8.54508 10.1834C8.50012 10.1673 8.45355 10.1513 8.40859 10.1352L8.31224 10.0999C8.24801 10.0774 8.18378 10.0533 8.12115 10.0292C8.08421 10.0148 8.04728 10.0019 8.01035 9.98748C7.96057 9.96821 7.91239 9.94894 7.86261 9.92967C7.81123 9.90879 7.75823 9.88792 7.70685 9.86704L7.60568 9.82529L7.48043 9.7739L7.38408 9.73376L7.28452 9.6904L7.1978 9.65186L7.11912 9.61653L7.03883 9.5796L6.95693 9.54106L6.85255 9.49288L6.74336 9.4415C6.70482 9.42223 6.66628 9.40456 6.62774 9.38529L6.52978 9.33712C4.80192 8.4748 3.24267 7.31218 1.92269 5.90227C1.88254 5.86052 1.8167 5.85731 1.77335 5.89746C1.75247 5.91673 1.73962 5.94563 1.73962 5.97454L1.74284 10.9413V11.3444C1.74284 11.5788 1.85845 11.7972 2.05276 11.9273C3.31654 12.772 4.80353 13.22 6.32424 13.2168Z",
  },
  {
    fill: "#133C9A",
    d: "M14.8656 6.21539C13.8844 5.73525 12.7619 5.63248 11.7101 5.92795C11.6652 5.94079 11.6218 5.95364 11.5784 5.96649C11.5479 5.97612 11.5174 5.98576 11.4853 5.997C11.4243 6.01787 11.3633 6.04036 11.3039 6.06284C11.1963 6.10459 11.0919 6.15116 10.9875 6.20094C10.8783 6.25393 10.7707 6.31174 10.6663 6.37276C10.5588 6.43539 10.456 6.50283 10.3548 6.57509C10.2825 6.62648 10.2119 6.67947 10.1428 6.73407C10.0674 6.79509 9.99511 6.85611 9.92445 6.92195C9.88591 6.95728 9.84898 6.99261 9.81044 7.02954L9.61453 7.22224L9.47482 7.36034L9.32227 7.51129L9.17614 7.65581L9.02038 7.80997L8.83892 7.98982L8.70564 8.1215L8.66067 8.16485C8.6398 8.18573 8.61732 8.20821 8.59483 8.22909L8.56272 8.2612L8.51294 8.30777C8.49367 8.32544 8.476 8.34149 8.45673 8.35916C7.97338 8.80397 7.43383 9.18455 6.85413 9.49447L6.9585 9.54265L7.0404 9.58119L7.12069 9.61812L7.19938 9.65345L7.28609 9.69199L7.38565 9.73534L7.482 9.77549L7.60725 9.82688L7.70842 9.86863C7.75981 9.8895 7.8128 9.91038 7.86419 9.93125C7.91236 9.95052 7.96214 9.9698 8.01192 9.98907C8.04886 10.0035 8.08579 10.0164 8.12272 10.0308C8.18696 10.0549 8.25119 10.0774 8.31382 10.1015L8.41016 10.1368C8.45513 10.1529 8.50009 10.1689 8.54666 10.185L8.65907 10.2235C8.71366 10.2412 8.76826 10.2604 8.82447 10.2781C8.88228 10.2974 8.94008 10.315 8.99789 10.3343C9.06855 10.3568 9.14081 10.3777 9.21147 10.4002C9.25964 10.4146 9.30782 10.4291 9.35439 10.4419C9.45073 10.4692 9.54708 10.4965 9.64343 10.5222C9.67876 10.5318 9.71248 10.5399 9.74781 10.5495C9.81365 10.5656 9.87949 10.5784 9.94533 10.5912C10.0208 10.6041 10.0963 10.6153 10.1717 10.6234C10.2745 10.6346 10.3757 10.641 10.4769 10.6426C10.5684 10.6442 10.6599 10.641 10.7498 10.6346C10.8366 10.6282 10.9217 10.6185 11.0052 10.6057C11.1208 10.588 11.2364 10.5623 11.3504 10.5318C11.4259 10.511 11.5014 10.4869 11.5752 10.4596C11.6427 10.4355 11.7101 10.4082 11.776 10.3777C11.8514 10.344 11.9269 10.3054 11.9992 10.2653C12.0345 10.246 12.0698 10.2251 12.1052 10.2026C12.1405 10.1818 12.1726 10.1593 12.2047 10.1384C12.2561 10.1031 12.3075 10.0677 12.3573 10.0292C12.4006 9.99709 12.4424 9.96337 12.4825 9.92804C12.5548 9.86542 12.6254 9.79797 12.6929 9.72732C12.7266 9.69199 12.7587 9.65666 12.7908 9.61973C12.831 9.57316 12.8711 9.52498 12.9081 9.47681C12.9386 9.43827 12.9675 9.39812 12.9964 9.35637C13.0767 9.24075 13.1505 9.12032 13.2164 8.99506L13.2919 8.84572L13.9631 7.50807L13.9711 7.49202C14.1927 7.01348 14.4946 6.58312 14.8656 6.21539Z",
  },
] as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function resolveLocale(propLocale: string | undefined): string {
  if (propLocale) return propLocale;
  if (typeof document !== "undefined" && document.documentElement?.lang) {
    return document.documentElement.lang;
  }
  return "en";
}

function platformDisplayName(locale: string, platform: string): string {
  if (platform === "feishu") return locale.startsWith("zh") ? "飞书" : "Feishu";
  if (platform === "lark") return "Lark";
  if (platform === "simulator") return copy(locale, "platform.simulator");
  return copy(locale, "tool.channel-fallback");
}

function deliveryStatusTone(status: ChannelDeliveryStatus): "info" | "success" | "warning" | "danger" {
  if (status === "delivered") return "success";
  if (status === "partial" || status === "queued") return "warning";
  if (status === "failed") return "danger";
  return "info";
}

function deliveryStatusCopyKey(status: ChannelDeliveryStatus): CopyKey {
  if (status === "sending") return "tool.status.sending";
  if (status === "queued") return "tool.status.queued";
  if (status === "partial") return "tool.status.partial";
  if (status === "failed") return "tool.status.failed";
  return "tool.status.delivered";
}

function replyModeLabel(locale: string, replyMode: string | undefined): string | undefined {
  if (!replyMode) return undefined;
  const lower = replyMode.toLowerCase();
  if (lower === "reply") return copy(locale, "tool.reply-mode.reply");
  if (lower === "thread") return copy(locale, "tool.reply-mode.thread");
  return undefined;
}

function targetKindLabel(locale: string, targetKind: string | undefined): string | undefined {
  if (!targetKind) return undefined;
  const lower = targetKind.toLowerCase();
  if (lower === "direct") return copy(locale, "tool.target.direct");
  if (lower === "group") return copy(locale, "tool.target.group");
  if (lower === "thread") return copy(locale, "tool.target.thread");
  return undefined;
}

function formatReadableTarget(
  locale: string,
  targetLabel: string | undefined,
  targetKind: string | undefined,
): string | undefined {
  if (targetLabel && !OPAQUE_CHANNEL_ID_RE.test(targetLabel)) return targetLabel;
  return targetKindLabel(locale, targetKind) ?? targetLabel;
}

function contentTypePlaceholder(locale: string, contentType: string | undefined): string | undefined {
  if (!contentType) return undefined;
  const lower = contentType.toLowerCase();
  if (lower === "image") return copy(locale, "tool.content.image");
  if (lower === "card") return copy(locale, "tool.content.card");
  if (lower === "file") return copy(locale, "tool.content.file");
  if (lower === "audio") return copy(locale, "tool.content.audio");
  if (lower === "video") return copy(locale, "tool.content.video");
  if (lower === "richtext") return copy(locale, "tool.content.richtext");
  return undefined;
}

function formatCompactLocalTimestamp(iso: string, nowMs = Date.now()): string | undefined {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return undefined;
  const d = new Date(ms);
  const now = new Date(nowMs);
  const hhmm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
    return hhmm;
  }
  const mmdd = `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  if (d.getFullYear() === now.getFullYear()) return `${mmdd} ${hhmm}`;
  return `${d.getFullYear()}-${mmdd} ${hhmm}`;
}

function formatFullLocalTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const local = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${
    pad2(d.getMinutes())
  }:${pad2(d.getSeconds())}`;
  return `${local} · ${iso}`;
}

function PlatformBrandMark(props: { readonly platform: string; readonly compact?: boolean }) {
  const size = props.compact ? 13 : 16;
  if (props.platform === "feishu" || props.platform === "lark") {
    return (
      <span
        className={props.compact ? "cxc-channel-tool-brand cxc-channel-tool-brand-compact" : "cxc-channel-tool-brand"}
        data-platform={props.platform}
        aria-hidden="true"
      >
        <svg
          className="cxc-channel-tool-brand-svg"
          width={size}
          height={size}
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          {FEISHU_LOGO_PATHS.map(path => <path key={path.fill} d={path.d} fill={path.fill} />)}
        </svg>
      </span>
    );
  }
  return (
    <span
      className={props.compact ? "cxc-channel-tool-brand cxc-channel-tool-brand-compact" : "cxc-channel-tool-brand"}
      data-platform={props.platform}
      aria-hidden="true"
    >
      <Icon name={props.platform === "simulator" ? "host:layers" : "host:chat"} />
    </span>
  );
}

function TimestampTag(props: { readonly sentAt: string | undefined }) {
  const rawId = useId();
  if (!props.sentAt) return null;
  const compact = formatCompactLocalTimestamp(props.sentAt);
  if (!compact) return null;
  const tipId = `cxc-tool-time-${rawId.replaceAll(":", "")}`;
  return (
    <span className="cxc-channel-tool-tip-wrap">
      <time
        className="cxc-channel-tool-timestamp"
        data-channel-timestamp={props.sentAt}
        dateTime={props.sentAt}
        tabIndex={0}
        aria-describedby={tipId}
      >
        {compact}
      </time>
      <span id={tipId} role="tooltip" className="cxc-channel-tool-tooltip">
        {formatFullLocalTimestamp(props.sentAt)}
      </span>
    </span>
  );
}

function DeliveryBadge(props: {
  readonly locale: string;
  readonly status: ChannelDeliveryStatus;
  readonly statusLabel?: string;
}) {
  const label = props.statusLabel ?? copy(props.locale, deliveryStatusCopyKey(props.status));
  return (
    <StatusBadge
      className="cxc-channel-tool-status"
      tone={deliveryStatusTone(props.status)}
      data-delivery-status={props.status}
    >
      {props.status === "sending" ? <span className="cxc-channel-tool-pulse" aria-hidden="true" /> : null}
      <span>{label}</span>
    </StatusBadge>
  );
}

function RawToolToggle(props: {
  readonly locale: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const rawId = useId();
  const label = copy(props.locale, props.expanded ? "tool.raw.hide" : "tool.raw.show");
  const tipId = `cxc-tool-raw-${rawId.replaceAll(":", "")}`;
  return (
    <span className="cxc-channel-tool-tip-wrap">
      <button
        type="button"
        className="cxc-channel-tool-raw-toggle"
        aria-expanded={props.expanded}
        aria-label={label}
        aria-describedby={tipId}
        onClick={props.onToggle}
      >
        <Icon name="host:info" />
      </button>
      <span id={tipId} role="tooltip" className="cxc-channel-tool-tooltip">
        {label}
      </span>
    </span>
  );
}

function LegacyInlineStyles() {
  if (typeof __CORDISX_GRAPH_STYLES__ !== "undefined" && __CORDISX_GRAPH_STYLES__) return null;
  return <style>{styles}</style>;
}

function batchItemGlyph(status: ChannelDeliveryStatus | undefined): string {
  if (status === "delivered") return "✓";
  if (status === "failed") return "✗";
  if (status === "sending" || status === "queued") return "…";
  return "·";
}

function resolveBatchStatusLabel(locale: string, data: ChannelToolRenderData): string | undefined {
  if (data.statusLabel) return data.statusLabel;
  if (data.kind !== "send-many") return undefined;
  const total = data.totalCount ?? data.items?.length ?? 0;
  const sent = data.sentCount ?? 0;
  if (data.status === "sending") return copy(locale, "tool.status.sending");
  if (data.status === "partial") {
    return total > 0
      ? `${sent}/${total} ${copy(locale, "tool.status.partial")}`
      : copy(locale, "tool.status.partial");
  }
  if (data.status === "failed") return copy(locale, "tool.status.all-failed");
  if (data.status === "queued") {
    return total > 0
      ? `${data.queuedCount ?? total}/${total} ${copy(locale, "tool.status.queued")}`
      : copy(locale, "tool.status.queued");
  }
  if (total > 0 && sent > 0) {
    return `${sent}/${total} ${copy(locale, "tool.status.delivered")}`;
  }
  return copy(locale, "tool.status.delivered");
}

function BatchRecipientsView(props: {
  readonly locale: string;
  readonly data: ChannelToolRenderData;
  readonly items: readonly ChannelToolTargetItem[];
}) {
  const [expanded, setExpanded] = useState(false);
  const isHomogeneous = props.data.isHomogeneous !== false;
  const visibleCount = expanded ? props.items.length : Math.min(MAX_COLLAPSED_BATCH_TARGETS, props.items.length);
  const visibleItems = props.items.slice(0, visibleCount);
  const hiddenCount = Math.max(0, props.items.length - visibleItems.length);
  const extraTruncated = Math.max(0, (props.data.totalCount ?? props.items.length) - props.items.length);
  const moreText = copy(props.locale, "tool.batch.more").replace("{count}", String(hiddenCount + extraTruncated));

  if (isHomogeneous) {
    return (
      <div className="cxc-channel-tool-batch-wrap" data-batch-layout="homogeneous">
        {props.data.body !== undefined
          ? <div className="cxc-channel-tool-body">{props.data.body}</div>
          : null}
        <div className="cxc-channel-tool-batch-chips" role="list">
          {visibleItems.map((item, index) => {
            const targetText = formatReadableTarget(props.locale, item.label ?? item.id, item.kind) ?? `#${index + 1}`;
            return (
              <span
                key={`${item.id ?? item.label ?? "target"}-${index}`}
                role="listitem"
                className="cxc-channel-tool-batch-chip"
                data-delivery-status={item.status}
              >
                <PlatformBrandMark platform={item.platform ?? props.data.platform} compact />
                <span className="cxc-channel-tool-batch-chip-name">{targetText}</span>
                <span
                  className="cxc-channel-tool-batch-chip-status"
                  data-delivery-status={item.status}
                  aria-label={item.error ?? item.code}
                >
                  {batchItemGlyph(item.status)}
                </span>
              </span>
            );
          })}
          {hiddenCount > 0
            ? (
              <button
                type="button"
                className="cxc-channel-tool-batch-more-btn"
                onClick={() => setExpanded(true)}
              >
                {moreText}
              </button>
            )
            : null}
          {expanded && props.items.length > MAX_COLLAPSED_BATCH_TARGETS
            ? (
              <button
                type="button"
                className="cxc-channel-tool-batch-more-btn"
                onClick={() => setExpanded(false)}
              >
                {copy(props.locale, "tool.batch.collapse")}
              </button>
            )
            : null}
        </div>
      </div>
    );
  }

  return (
    <div className="cxc-channel-tool-batch-wrap" data-batch-layout="heterogeneous">
      <ul className="cxc-channel-tool-batch">
        {visibleItems.map((item, index) => {
          const targetText = formatReadableTarget(props.locale, item.label ?? item.id, item.kind) ?? `#${index + 1}`;
          const preview = item.title && item.text ? `${item.title}\n${item.text}` : (item.text ?? item.title);
          return (
            <li
              key={`${item.id ?? item.label ?? "target"}-${index}`}
              className="cxc-channel-tool-batch-item"
              data-delivery-status={item.status}
            >
              <div className="cxc-channel-tool-batch-row">
                <span className="cxc-channel-tool-batch-target-wrap">
                  <PlatformBrandMark platform={item.platform ?? props.data.platform} compact />
                  <span className="cxc-channel-tool-batch-target">{targetText}</span>
                  {item.accountLabel
                    ? <span className="cxc-channel-tool-account">· {item.accountLabel}</span>
                    : null}
                </span>
                {item.status
                  ? (
                    <span className="cxc-channel-tool-batch-chip-status" data-delivery-status={item.status}>
                      {batchItemGlyph(item.status)}
                    </span>
                  )
                  : null}
              </div>
              {preview
                ? <div className="cxc-channel-tool-batch-text">{preview}</div>
                : null}
              {item.error || item.code
                ? <div className="cxc-channel-tool-error">{item.error ?? item.code}</div>
                : null}
            </li>
          );
        })}
      </ul>
      {hiddenCount > 0
        ? (
          <button
            type="button"
            className="cxc-channel-tool-batch-more-btn"
            onClick={() => setExpanded(true)}
          >
            {moreText}
          </button>
        )
        : null}
      {expanded && props.items.length > MAX_COLLAPSED_BATCH_TARGETS
        ? (
          <button
            type="button"
            className="cxc-channel-tool-batch-more-btn"
            onClick={() => setExpanded(false)}
          >
            {copy(props.locale, "tool.batch.collapse")}
          </button>
        )
        : null}
    </div>
  );
}

export function ChannelPromotedMessageRenderer(props: ToolRendererProps<ChannelToolRenderData>) {
  const { data } = props;
  const locale = resolveLocale(props.locale);
  const [showRaw, setShowRaw] = useState(false);
  const isBatch = data.kind === "send-many";
  const platformName = platformDisplayName(locale, data.platform);
  const accountLabel = data.accountLabel && data.accountLabel !== platformName ? data.accountLabel : undefined;
  const modeCue = isBatch ? undefined : replyModeLabel(locale, data.replyMode);
  const singleTarget = isBatch ? undefined : formatReadableTarget(locale, data.targetLabel, data.targetKind);
  const actionCue = isBatch
    ? copy(locale, "tool.action.send-many")
    : data.kind === "ask"
    ? copy(locale, "tool.action.ask")
    : undefined;
  const batchTargetCountLabel = isBatch && data.totalCount !== undefined && data.totalCount > 0
    ? copy(locale, "tool.batch.targets").replace("{count}", String(data.totalCount))
    : undefined;
  const effectiveStatusLabel = isBatch ? resolveBatchStatusLabel(locale, data) : data.statusLabel;
  const bodyFallback = !isBatch && data.body === undefined
    ? contentTypePlaceholder(locale, data.contentType)
    : undefined;

  return (
    <article
      className="cxc-channel-tool-message"
      data-channel-tool={data.kind}
      data-channel-platform={data.platform}
      data-channel-status={data.status}
      data-theme={props.theme}
      data-highlighted={props.highlighted ? "true" : undefined}
      onContextMenu={props.onOpenContextMenu}
    >
      <LegacyInlineStyles />
      <header className="cxc-channel-tool-header">
        <div className="cxc-channel-tool-identity">
          <PlatformBrandMark platform={data.platform} />
          <span className="cxc-channel-tool-platform">{platformName}</span>
          {accountLabel
            ? (
              <span className="cxc-channel-tool-account">
                <span aria-hidden="true">·</span>
                <span>{accountLabel}</span>
              </span>
            )
            : null}
          {actionCue
            ? (
              <span className="cxc-channel-tool-action">
                <span aria-hidden="true">·</span>
                <span>{actionCue}</span>
              </span>
            )
            : null}
          {batchTargetCountLabel
            ? (
              <span className="cxc-channel-tool-count">
                <span aria-hidden="true">·</span>
                <span>{batchTargetCountLabel}</span>
              </span>
            )
            : null}
          {singleTarget
            ? (
              <span className="cxc-channel-tool-target">
                <span aria-hidden="true">→</span>
                <span>{singleTarget}</span>
              </span>
            )
            : null}
          {modeCue ? <span className="cxc-channel-tool-mode">{modeCue}</span> : null}
        </div>
        <div className="cxc-channel-tool-controls">
          <TimestampTag sentAt={data.sentAt} />
          <DeliveryBadge
            locale={locale}
            status={data.status}
            {...(effectiveStatusLabel ? { statusLabel: effectiveStatusLabel } : {})}
          />
          <RawToolToggle
            locale={locale}
            expanded={showRaw}
            onToggle={() => setShowRaw(open => !open)}
          />
        </div>
      </header>

      {isBatch && data.items && data.items.length > 0
        ? <BatchRecipientsView locale={locale} data={data} items={data.items} />
        : data.body !== undefined
        ? <div className="cxc-channel-tool-body">{data.body}</div>
        : bodyFallback
        ? <div className="cxc-channel-tool-body cxc-channel-tool-body-muted">{bodyFallback}</div>
        : null}

      {data.kind === "ask" && data.options && data.options.length > 0
        ? (
          <ol className="cxc-channel-tool-options">
            {data.options.map((option, index) => (
              <li key={`${option.value ?? option.label}-${index}`} className="cxc-channel-tool-option">
                <span className="cxc-channel-tool-option-index">{index + 1}.</span>
                <span className="cxc-channel-tool-option-label">{option.label}</span>
              </li>
            ))}
          </ol>
        )
        : null}

      {data.status === "failed" && (data.errorMessage || data.errorCode)
        ? (
          <div className="cxc-channel-tool-error" role="status">
            {data.errorMessage ?? data.errorCode}
          </div>
        )
        : null}

      {showRaw
        ? <div className="cxc-channel-tool-raw">{props.renderRawToolCall()}</div>
        : null}
    </article>
  );
}

export function ChannelReactionStepRenderer(props: ToolRendererProps<ChannelToolRenderData>) {
  const { data } = props;
  const locale = resolveLocale(props.locale);
  const [showRaw, setShowRaw] = useState(false);
  const actionLabel = copy(
    locale,
    data.reactionAction === "remove" ? "tool.reaction.remove" : "tool.reaction.add",
  );
  const emojiText = data.emojiDisplay ?? data.emoji;
  const summaryText = data.summary
    ?? [actionLabel, emojiText].filter(Boolean).join(" ");

  return (
    <div
      className="cxc-channel-tool-step"
      data-channel-tool="reaction"
      data-channel-platform={data.platform}
      data-channel-status={data.status}
      data-theme={props.theme}
      data-highlighted={props.highlighted ? "true" : undefined}
      onContextMenu={props.onOpenContextMenu}
    >
      <LegacyInlineStyles />
      <div className="cxc-channel-tool-step-row">
        <div className="cxc-channel-tool-identity">
          <PlatformBrandMark platform={data.platform} />
          <span className="cxc-channel-tool-step-summary">{summaryText}</span>
          {data.targetLabel
            ? (
              <span className="cxc-channel-tool-target">
                <span aria-hidden="true">·</span>
                <span>{data.targetLabel}</span>
              </span>
            )
            : null}
        </div>
        <div className="cxc-channel-tool-controls">
          <TimestampTag sentAt={data.sentAt} />
          <DeliveryBadge
            locale={locale}
            status={data.status}
            {...(data.statusLabel ? { statusLabel: data.statusLabel } : {})}
          />
          <RawToolToggle
            locale={locale}
            expanded={showRaw}
            onToggle={() => setShowRaw(open => !open)}
          />
        </div>
      </div>
      {data.status === "failed" && (data.errorMessage || data.errorCode)
        ? (
          <div className="cxc-channel-tool-error" role="status">
            {data.errorMessage ?? data.errorCode}
          </div>
        )
        : null}
      {showRaw
        ? <div className="cxc-channel-tool-raw">{props.renderRawToolCall()}</div>
        : null}
    </div>
  );
}
