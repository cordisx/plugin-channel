import type { createElement } from "cordisx/react";
import * as cordisxUi from "cordisx/ui";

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

const WORKSPACE_COLUMNS_KEY = ["Workspace", "Columns"].join("");

/** Feature-detect the Host WorkspaceColumns primitive while keeping older Hosts on CSS fallback. */
export function resolveWorkspaceColumns(): HostWorkspaceColumnsComponent | undefined {
  const candidate = Reflect.get(cordisxUi, WORKSPACE_COLUMNS_KEY);
  return typeof candidate === "function" ? (candidate as HostWorkspaceColumnsComponent) : undefined;
}
