import type { BrandIconV1 } from "@cordisx/protocol/brand-icon/v1";
import type { CordisXCommands, CordisXLocalizedText } from "cordisx/contracts";
import type {
  ButtonHTMLAttributes,
  createElement,
  CSSProperties,
  HTMLAttributes,
  KeyboardEventHandler,
  ReactElement,
  ReactNode,
  Ref,
} from "cordisx/react";
import * as cordisxUi from "cordisx/ui";
import type {
  MarkdownEditorHandle,
  MarkdownEditorProps,
  MarkdownEditorSelection,
  MarkdownViewerProps,
  SelectProps,
} from "cordisx/ui";

type HostElement = ReturnType<typeof createElement>;

export interface HostWorkspaceColumnsProps {
  readonly className?: string;
  readonly middle?: HostElement | null | false;
  readonly main: HostElement;
  readonly middleLabel?: string;
  readonly mainLabel?: string;
  readonly separatorLabel?: string;
  readonly initialMiddleSize?: number;
  readonly minMiddleSize?: number;
  readonly maxMiddleSize?: number;
  readonly narrowBreakpoint?: number;
  readonly narrowView?: "middle" | "main";
  readonly defaultNarrowView?: "middle" | "main";
  readonly onNarrowViewChange?: (view: "middle" | "main") => void;
  readonly onNarrowModeChange?: (narrow: boolean) => void;
  readonly narrowBackLabel?: string;
  readonly middleCollapsible?: boolean;
  readonly middleCollapsed?: boolean;
  readonly defaultMiddleCollapsed?: boolean;
  readonly onMiddleCollapsedChange?: (collapsed: boolean) => void;
  readonly collapseMiddleLabel?: string;
  readonly expandMiddleLabel?: string;
}

export type HostWorkspaceColumnsComponent = (props: HostWorkspaceColumnsProps) => HostElement;

export interface HostIconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "color"> {
  readonly icon: ReactNode;
  readonly label: string;
  readonly description?: string;
  readonly active?: boolean;
  readonly tone?: "default" | "primary" | "danger";
  readonly size?: "small" | "medium";
  readonly statusDot?: "ready" | "warning" | "error" | "muted";
  readonly ref?: Ref<HTMLButtonElement>;
}

export type HostIconButtonComponent = (props: HostIconButtonProps) => HostElement;

export interface HostBrandIconProps extends HTMLAttributes<HTMLSpanElement> {
  readonly kind: "runtime" | "provider" | "model";
  readonly id?: string;
  readonly label?: string;
  readonly icon?: BrandIconV1;
  readonly size?: 14 | 16 | 18 | 20;
}

export type HostBrandIconComponent = (props: HostBrandIconProps) => HostElement;

export interface HostNavTreeProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

export interface HostNavTreeGroupProps extends Omit<HTMLAttributes<HTMLDivElement>, "id"> {
  readonly id: string;
  readonly label: ReactNode;
  readonly icon?: ReactNode;
  readonly expanded: boolean;
  readonly onExpandedChange: (expanded: boolean) => void;
  readonly active?: boolean;
  readonly actions?: ReactNode;
  readonly toggleLabel?: string;
  readonly children?: ReactNode;
}

export interface HostNavTreeItemProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onSelect"> {
  readonly label: ReactNode;
  readonly icon?: ReactNode;
  readonly active?: boolean;
  readonly trailing?: ReactNode;
  readonly onSelect?: () => void;
  readonly ref?: Ref<HTMLButtonElement>;
}

export interface HostNavTreePrimitives {
  readonly NavTree: (props: HostNavTreeProps) => HostElement;
  readonly NavTreeGroup: (props: HostNavTreeGroupProps) => HostElement;
  readonly NavTreeItem: (props: HostNavTreeItemProps) => HostElement;
}

export interface HostPopoverProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: ReactElement;
  readonly content: ReactNode;
  readonly placement?: "top" | "bottom";
  readonly align?: "start" | "end";
  readonly role?: "menu" | "listbox" | "dialog";
  readonly "aria-label"?: string;
  readonly className?: string;
  readonly style?: CSSProperties;
}

export type HostPopoverComponent = (props: HostPopoverProps) => ReactElement;

export type HostMessageComposerSubmitShortcut = "enter" | "mod-enter";
export type HostMessageComposerLayout = "stacked" | "auto";

export interface HostMessageComposerProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly onSubmit: () => void | Promise<void>;
  readonly layout?: HostMessageComposerLayout;
  readonly placeholder?: string;
  readonly "aria-label"?: string;
  readonly "aria-describedby"?: string;
  readonly "aria-controls"?: string;
  readonly "aria-activedescendant"?: string;
  readonly disabled?: boolean;
  readonly submitting?: boolean;
  readonly submitDisabled?: boolean;
  readonly submitShortcut?: HostMessageComposerSubmitShortcut;
  readonly submitLabel?: string;
  readonly submitTitle?: string;
  readonly submitAction?: ReactNode;
  readonly minRows?: number;
  readonly maxHeight?: number | string;
  readonly maxLength?: number;
  readonly topSlot?: ReactNode;
  readonly leadingActions?: ReactNode;
  readonly trailingActions?: ReactNode;
  readonly footerSlot?: ReactNode;
  readonly dragActive?: boolean;
  readonly editorRef?: Ref<MarkdownEditorHandle>;
  readonly onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  readonly onCompositionStart?: MarkdownEditorProps["onCompositionStart"];
  readonly onCompositionEnd?: MarkdownEditorProps["onCompositionEnd"];
  readonly onSelectionChange?: (selection: MarkdownEditorSelection) => void;
  readonly onPaste?: HTMLAttributes<HTMLDivElement>["onPaste"];
  readonly onDragEnter?: HTMLAttributes<HTMLDivElement>["onDragEnter"];
  readonly onDragOver?: HTMLAttributes<HTMLDivElement>["onDragOver"];
  readonly onDragLeave?: HTMLAttributes<HTMLDivElement>["onDragLeave"];
  readonly onDrop?: HTMLAttributes<HTMLDivElement>["onDrop"];
  readonly className?: string;
  readonly style?: CSSProperties;
}

export type HostMessageComposerComponent = (props: HostMessageComposerProps) => HostElement;
export type HostMarkdownViewerComponent = (props: MarkdownViewerProps) => HostElement;
export type HostSelectComponent = (props: SelectProps) => HostElement;

export interface HostSchemaFormFieldOption {
  readonly value: string | number | boolean;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
  readonly icon?: string;
}

export interface HostSchemaFormFieldGroup {
  readonly id: string;
  readonly title?: string;
  readonly description?: string;
}

export interface HostSchemaFormField {
  readonly key: string;
  readonly type: "boolean" | "string" | "number" | "integer" | "enum" | "select" | "radio" | "custom";
  readonly label: string;
  readonly description?: string;
  readonly placeholder?: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly defaultValue?: unknown;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly options?: readonly HostSchemaFormFieldOption[];
  readonly icon?: string;
  readonly group?: HostSchemaFormFieldGroup;
}

export interface HostDeclarativeSchemaFormSnapshot {
  readonly value: Readonly<Record<string, unknown>>;
  readonly valid: boolean;
  readonly issues: readonly { readonly path: readonly string[]; readonly message: string }[];
}

export interface HostDeclarativeSchemaFormProps {
  readonly identity: string;
  readonly fields: readonly HostSchemaFormField[];
  readonly value: Readonly<Record<string, unknown>>;
  readonly locale?: string;
  readonly disabled?: boolean;
  readonly hideFooter?: boolean;
  readonly onChange: (snapshot: HostDeclarativeSchemaFormSnapshot) => void;
  readonly onValidationChange?: (snapshot: HostDeclarativeSchemaFormSnapshot) => void;
}

export type HostDeclarativeSchemaFormComponent = (props: HostDeclarativeSchemaFormProps) => HostElement;

/** Resolve Host `SchemaForm` when it supports declarative `fields` with `group` cards. */
export function resolveDeclarativeSchemaForm(): HostDeclarativeSchemaFormComponent | undefined {
  const candidate = Reflect.get(cordisxUi, "SchemaForm");
  if (typeof candidate !== "function") return undefined;
  return candidate as unknown as HostDeclarativeSchemaFormComponent;
}

function resolveUiExport<T>(name: string): T | undefined {
  const candidate = Reflect.get(cordisxUi, name);
  return typeof candidate === "function" ? (candidate as T) : undefined;
}

/** Feature-detect Host WorkspaceColumns while keeping older Hosts on CSS fallback. */
export function resolveWorkspaceColumns(): HostWorkspaceColumnsComponent | undefined {
  return resolveUiExport<HostWorkspaceColumnsComponent>(["Workspace", "Columns"].join(""));
}

/** Feature-detect Host IconButton while preserving fallback on older Hosts. */
export function resolveIconButton(): HostIconButtonComponent | undefined {
  return resolveUiExport<HostIconButtonComponent>(["Icon", "Button"].join(""));
}

/** Feature-detect Host BrandIcon while preserving fallback on older Hosts. */
export function resolveBrandIcon(): HostBrandIconComponent | undefined {
  return resolveUiExport<HostBrandIconComponent>(["Brand", "Icon"].join(""));
}

/** Feature-detect Host Popover while preserving anchored fallback on older Hosts. */
export function resolvePopover(): HostPopoverComponent | undefined {
  return resolveUiExport<HostPopoverComponent>(["Pop", "over"].join(""));
}

/** Feature-detect Host Shikitor-backed MessageComposer while preserving fallback on older Hosts. */
export function resolveMessageComposer(): HostMessageComposerComponent | undefined {
  return resolveUiExport<HostMessageComposerComponent>(["Message", "Composer"].join(""));
}

/** Feature-detect Host MarkdownViewer while preserving plain-text fallback on minimal stubs. */
export function resolveMarkdownViewer(): HostMarkdownViewerComponent | undefined {
  return resolveUiExport<HostMarkdownViewerComponent>(["Markdown", "Viewer"].join(""));
}

/** Feature-detect Host Select while preserving native fallback on minimal stubs. */
export function resolveSelect(): HostSelectComponent | undefined {
  return resolveUiExport<HostSelectComponent>("Select");
}

/** Feature-detect Host NavTree directory-tree primitives while preserving fallback on older Hosts. */
export function resolveNavTree(): HostNavTreePrimitives | undefined {
  const NavTree = resolveUiExport<HostNavTreePrimitives["NavTree"]>(["Nav", "Tree"].join(""));
  const NavTreeGroup = resolveUiExport<HostNavTreePrimitives["NavTreeGroup"]>(["Nav", "Tree", "Group"].join(""));
  const NavTreeItem = resolveUiExport<HostNavTreePrimitives["NavTreeItem"]>(["Nav", "Tree", "Item"].join(""));
  if (NavTree && NavTreeGroup && NavTreeItem) {
    return { NavTree, NavTreeGroup, NavTreeItem };
  }
  return undefined;
}

export interface ChannelHeaderHandlers {
  readonly toggleSearch: () => void;
  readonly openCreate?: () => boolean;
}

export interface ChannelHeaderBridge {
  readonly bind: (handlers: ChannelHeaderHandlers) => () => void;
  readonly tryOpenCreate: () => boolean;
  readonly dispose: () => void;
}

function disposeRegistration(handle: unknown): void {
  if (typeof handle === "function") {
    (handle as () => void)();
  } else if (handle && typeof handle === "object" && typeof Reflect.get(handle, "dispose") === "function") {
    (Reflect.get(handle, "dispose") as () => void).call(handle);
  }
}

/** Bridge Host-rendered `toggle-search` (and optional embedded create) commands to the mounted Channel workspace. */
export function createChannelHeaderBridge(
  commands: Pick<CordisXCommands, "register"> | undefined,
  searchTitle: CordisXLocalizedText,
): ChannelHeaderBridge {
  let disposed = false;
  let activeToken: symbol | undefined;
  let handlers: ChannelHeaderHandlers | undefined;
  let searchDisposer: unknown;

  const disposeSearchCommand = () => {
    disposeRegistration(searchDisposer);
    searchDisposer = undefined;
  };

  return {
    bind(nextHandlers) {
      if (disposed) return () => undefined;
      const token = Symbol("channel-header");
      activeToken = token;
      handlers = nextHandlers;
      if (commands && searchDisposer === undefined) {
        try {
          searchDisposer = commands.register(
            { id: "toggle-search", title: searchTitle },
            () => {
              if (!disposed) handlers?.toggleSearch();
            },
          );
        } catch {
          searchDisposer = undefined;
        }
      }
      return () => {
        if (activeToken !== token) return;
        activeToken = undefined;
        handlers = undefined;
        disposeSearchCommand();
      };
    },
    tryOpenCreate() {
      if (disposed || !handlers?.openCreate) return false;
      return handlers.openCreate();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      activeToken = undefined;
      handlers = undefined;
      disposeSearchCommand();
    },
  };
}
